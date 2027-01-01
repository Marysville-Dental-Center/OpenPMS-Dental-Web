// SPDX-License-Identifier: AGPL-3.0-or-later
//! The network under [`Link`]: TCP, TLS, WebSocket, and the uploads, each of which is a connection of its own. It decides nothing. When to connect, when to
//! give up and what to say is the link's; the limits hold here because a try that is dropped is ended at once, wherever it stands.

use crate::link::{Action, Event, Link, Signer};
use futures_util::{SinkExt, StreamExt};
use helper_protocol::{FromHelper, ImageKey, MAX_MESSAGE, Role, address};
use http_body_util::Full;
use hyper::{Request, StatusCode, body::Bytes};
use hyper_util::rt::TokioIo;
use rustls::{ClientConfig, pki_types::ServerName};
use sha2::{Digest, Sha256};
use std::{io, pin::Pin, sync::Arc, time::Duration};
use tokio::{
    net::TcpStream,
    sync::mpsc::Receiver,
    task::JoinSet,
    time::{Instant, sleep_until, timeout},
};
use tokio_rustls::{TlsConnector, client::TlsStream};
use tokio_tungstenite::{
    WebSocketStream, client_async_with_config,
    tungstenite::{Message, protocol::WebSocketConfig},
};

/// A message that can't be sent for so long: nobody takes the bytes any more.
const SENDING: Duration = Duration::from_secs(10);
/// An upload that takes longer is given up. The server asks for the image again, with another ticket.
const UPLOADING: Duration = Duration::from_secs(120);

/// The one web server.
#[derive(Debug, Clone)]
pub struct Server {
    /// Its name, as it stands in its certificate.
    pub host: String,
    /// Its port.
    pub port: u16,
    /// What is trusted. On Windows that is what Windows trusts; there is no way to trust anything beside it.
    pub tls: Arc<ClientConfig>,
}

/// What the rest of the helper wants of the connection.
#[derive(Debug)]
pub enum Command {
    /// Say this, if there is a connection. Nothing is kept for later: what counts is offered anew at each connection.
    Say(FromHelper),
    /// Somebody opened or closed the window for pairing.
    Pair(bool),
    /// Give the files of an image over.
    Upload {
        /// Which.
        image: ImageKey,
        /// Its files, from the store.
        files: Vec<(Role, Vec<u8>)>,
        /// The ticket of the server's `send`.
        ticket: [u8; 32],
    },
}

type Socket = WebSocketStream<TlsStream<TcpStream>>;
type Try = Pin<Box<dyn Future<Output = io::Result<(Socket, [u8; 32])>> + Send>>;

enum Now {
    Nothing,
    Trying(Try),
    Stands(Box<Socket>),
}

fn other(why: impl Into<Box<dyn std::error::Error + Send + Sync>>) -> io::Error {
    io::Error::other(why)
}

impl Server {
    /// As a browser would write it. The server looks at it.
    fn authority(&self) -> String {
        if self.port == 443 { self.host.clone() } else { format!("{}:{}", self.host, self.port) }
    }

    /// The server's certificate is checked before a byte of ours is sent.
    async fn secure(&self) -> io::Result<TlsStream<TcpStream>> {
        let name = ServerName::try_from(self.host.clone()).map_err(other)?;
        let stream = TcpStream::connect((self.host.as_str(), self.port)).await?;
        stream.set_nodelay(true)?;
        TlsConnector::from(Arc::clone(&self.tls)).connect(name, stream).await
    }

    /// The connection, and the SHA-256 of the certificate it was made to.
    async fn connect(self) -> io::Result<(Socket, [u8; 32])> {
        let stream = self.secure().await?;
        let certificate = stream.get_ref().1.peer_certificates().and_then(<[_]>::first).ok_or_else(|| other("no certificate"))?;
        let certificate = Sha256::digest(certificate).into();
        let address = format!("wss://{}{}", self.authority(), address::CONNECTION);
        let limits = WebSocketConfig::default().max_message_size(Some(MAX_MESSAGE)).max_frame_size(Some(MAX_MESSAGE));
        let (socket, _) = client_async_with_config(address, stream, Some(limits)).await.map_err(other)?;
        Ok((socket, certificate))
    }

    async fn upload(&self, image: ImageKey, role: Role, ticket: &str, bytes: Vec<u8>) -> io::Result<()> {
        let stream = TokioIo::new(self.secure().await?);
        let (mut sender, connection) = hyper::client::conn::http1::handshake(stream).await.map_err(other)?;
        // It ends with `sender`.
        tokio::spawn(connection);
        let request = Request::put(address::upload(image, role)).header("host", self.authority()).header(address::TICKET, ticket);
        let answer = sender.send_request(request.body(Full::new(Bytes::from(bytes))).map_err(other)?).await.map_err(other)?;
        if answer.status() == StatusCode::NO_CONTENT { Ok(()) } else { Err(other(format!("the server answered {}", answer.status()))) }
    }

    async fn upload_all(self, image: ImageKey, files: Vec<(Role, Vec<u8>)>, ticket: [u8; 32]) -> io::Result<()> {
        let ticket: String = ticket.iter().map(|byte| format!("{byte:02x}")).collect();
        for (role, bytes) in files {
            self.upload(image, role, &ticket, bytes).await?;
        }
        Ok(())
    }
}

/// Keeps the connection for as long as `commands` is open. `tell` gets every action that isn't done here: all but connecting, dropping and sending.
pub async fn run<S: Signer>(server: Server, mut link: Link<S>, mut commands: Receiver<Command>, mut tell: impl FnMut(Action)) {
    let began = Instant::now();
    let (mut now, mut uploads) = (Now::Nothing, JoinSet::new());
    loop {
        let wakes = link.wakes();
        let wake = async {
            match wakes {
                Some(at) => sleep_until(began + at).await,
                None => std::future::pending().await,
            }
        };
        let mut said = None;
        let event = tokio::select! {
            () = wake => Event::Tick,
            command = commands.recv() => {
                let at = began.elapsed();
                let actions = match command {
                    None => return,
                    Some(Command::Say(message)) => link.say(message, at).into_iter().collect(),
                    Some(Command::Pair(wants)) => link.pair(wants, at),
                    Some(Command::Upload { image, files, ticket }) => {
                        // The server asks for one at a time: the ticket before this one is void.
                        uploads.abort_all();
                        uploads.spawn(timeout(UPLOADING, server.clone().upload_all(image, files, ticket)));
                        vec![]
                    }
                };
                act(actions, &server, &mut link, &mut now, began, &mut tell).await;
                continue;
            }
            Some(done) = uploads.join_next() => {
                if let Ok(Err(_) | Ok(Err(_))) = done {
                    tell(Action::Log("an upload failed"));
                }
                continue;
            }
            next = next(&mut now) => match next {
                Next::Connected(socket, certificate) => {
                    now = Now::Stands(socket);
                    Event::Connected(certificate)
                }
                Next::Text(text) => Event::Text(said.insert(text)),
                Next::Nothing => continue,
                Next::Closed => {
                    now = Now::Nothing;
                    Event::Closed
                }
            },
        };
        let actions = link.on(event, began.elapsed(), spread());
        act(actions, &server, &mut link, &mut now, began, &mut tell).await;
    }
}

fn spread() -> u8 {
    let mut byte = [0];
    // Without random numbers all helpers come at the same time, and nothing worse.
    let _ = getrandom::fill(&mut byte);
    byte[0]
}

enum Next {
    Connected(Box<Socket>, [u8; 32]),
    Text(String),
    /// Something that isn't a message, like a ping, which is answered by the library.
    Nothing,
    Closed,
}

async fn next(now: &mut Now) -> Next {
    match now {
        Now::Nothing => std::future::pending().await,
        Now::Trying(attempt) => match attempt.await {
            Ok((socket, certificate)) => Next::Connected(Box::new(socket), certificate),
            Err(_) => Next::Closed,
        },
        Now::Stands(socket) => match socket.next().await {
            Some(Ok(Message::Text(text))) => Next::Text(text.as_str().to_owned()),
            Some(Ok(Message::Ping(_) | Message::Pong(_))) => Next::Nothing,
            Some(Ok(_) | Err(_)) | None => Next::Closed,
        },
    }
}

async fn act<S: Signer>(actions: Vec<Action>, server: &Server, link: &mut Link<S>, now: &mut Now, began: Instant, tell: &mut impl FnMut(Action)) {
    let mut todo = std::collections::VecDeque::from(actions);
    while let Some(action) = todo.pop_front() {
        match action {
            Action::Connect => *now = Now::Trying(Box::pin(server.clone().connect())),
            Action::Drop => *now = Now::Nothing,
            Action::Send(text) => {
                let Now::Stands(socket) = now else { continue };
                if !matches!(timeout(SENDING, socket.send(Message::text(text))).await, Ok(Ok(()))) {
                    *now = Now::Nothing;
                    todo.extend(link.on(Event::Closed, began.elapsed(), spread()));
                }
            }
            other => tell(other),
        }
    }
}
