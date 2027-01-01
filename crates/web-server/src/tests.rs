// SPDX-License-Identifier: AGPL-3.0-or-later
//! The whole server against a made-up API.

use crate::{App, routes};
use api_client::{Api, Issued, Limits, SignInUser};
use axum::{
    Json, Router,
    body::{Body, to_bytes},
    extract::State,
    http::{HeaderMap, Method, Request, StatusCode, Uri, header},
    response::{IntoResponse, Response},
    routing::{any, get, post},
};
use futures_util::StreamExt;
use serde_json::{Value, json};
use std::{
    sync::{Arc, Mutex},
    time::Duration,
};
use tokio::{io::AsyncReadExt, net::TcpListener, time::timeout};
use tower::ServiceExt;

/// What the made-up API was asked, and what it does.
#[derive(Default)]
struct Asked {
    /// Method, address, token, and which of the page's headers came through.
    requests: Vec<(String, String, String, Vec<String>)>,
    /// The token that is good; the refresh token is the same with `r` before it.
    token: u32,
    /// The token is too old; only a refresh gives a good one.
    stale: bool,
    /// Once set, the session is over.
    ended: Option<&'static str>,
}

type Made = Arc<Mutex<Asked>>;

const SHORT: Limits = Limits { connect: Duration::from_millis(500), answer: Duration::from_secs(2), silence: Duration::from_millis(500) };

const EVENTS: &str = "id: 5\nevent: position\ndata: {\"Series\":\"a\",\"EventNum\":5}\n\nid: 6\nevent: appointment.updated\ndata: {\"EventNum\":6,\"Type\":\"appointment.updated\"}\n\n";

fn tokens(number: u32) -> Value {
    json!({ "AccessToken": format!("t{number}"), "RefreshToken": format!("rt{number}"), "ExpiresAt": "2027-01-01T08:00:00-08:00", "IdleTimeout": "00:20:00" })
}

fn refused(reason: &str) -> Response {
    let problem = json!({ "type": "about:blank", "title": "Ended", "status": 401, "code": "session_ended", "EndedReason": reason });
    (StatusCode::UNAUTHORIZED, Json(problem)).into_response()
}

async fn refresh(State(made): State<Made>, Json(body): Json<Value>) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    if let Some(reason) = asked.ended {
        return refused(reason);
    }
    assert_eq!(body["RefreshToken"], format!("rt{}", asked.token), "a refresh token is used once");
    asked.token += 1;
    asked.stale = false;
    Json(tokens(asked.token)).into_response()
}

async fn anything(State(made): State<Made>, method: Method, uri: Uri, headers: HeaderMap) -> Response {
    let mut asked = made.lock().expect("no test panics while it holds this");
    let token = headers.get(header::AUTHORIZATION).and_then(|v| v.to_str().ok()).unwrap_or_default().to_owned();
    let names = headers.keys().map(ToString::to_string).collect();
    let good = token == format!("Bearer t{}", asked.token) && asked.ended.is_none() && !asked.stale;
    asked.requests.push((method.to_string(), uri.to_string(), token, names));
    if !good {
        return refused("Idle");
    }
    ([("etag", "\"2\""), ("openpms-as-of", "a-5"), ("x-of-the-api", "1"), ("set-cookie", "a=b")], Json(json!({ "AptNum": 7 }))).into_response()
}

struct Trial {
    app: Arc<App>,
    made: Made,
    cookie: String,
    session: String,
    csrf: String,
}

/// A server with somebody signed in, and a made-up API behind it.
async fn signed_in() -> Trial {
    let made = Made::default();
    let api = Router::new()
        .route("/api/v1/auth/sessions/Refresh", post(refresh))
        .route("/api/v1/auth/sessions/SignOut", post(|| async { StatusCode::NO_CONTENT }))
        .route("/api/v1/events", get(|| async { ([(header::CONTENT_TYPE, "text/event-stream")], EVENTS) }))
        .fallback(any(anything))
        .with_state(Arc::clone(&made));
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let address = format!("http://{}", listener.local_addr().expect("an address"));
    tokio::spawn(async move { axum::serve(listener, api).await });

    let app = App::new(Api::plain(&address, SHORT), vec!["pms.example.com".into()]);
    let issued: Issued = serde_json::from_value(tokens(0)).expect("as the API writes it");
    let user = SignInUser { user_num: 3, user_name: "Front Desk".into() };
    let session = app.sessions.add(crate::sessions::Session::new(user, "192.0.2.7".into(), &issued), &app.api);
    Trial { cookie: format!("other=1; __Host-session={}", session.cookie()), session: session.id.clone(), csrf: session.csrf.clone(), app, made }
}

impl Trial {
    /// A request as our page sends it, changed by the test.
    async fn ask(&self, method: Method, address: &str, change: impl FnOnce(&mut HeaderMap)) -> Response {
        let mut request = Request::builder()
            .method(method)
            .uri(address)
            .header("host", "pms.example.com")
            .header("cookie", &self.cookie)
            .header("sec-fetch-site", "same-origin")
            .header("openpms-session", &self.session)
            .header("openpms-csrf", &self.csrf)
            .body(Body::from("{}"))
            .expect("a valid request");
        change(request.headers_mut());
        routes(&self.app).oneshot(request).await.expect("an answer")
    }

    fn requests(&self) -> Vec<(String, String, String, Vec<String>)> {
        self.made.lock().expect("no test panics while it holds this").requests.clone()
    }
}

async fn content(answer: Response) -> Value {
    serde_json::from_slice(&to_bytes(answer.into_body(), 1 << 20).await.expect("a whole answer")).expect("JSON")
}

async fn code(answer: Response) -> (u16, String) {
    let status = answer.status().as_u16();
    (status, content(answer).await["code"].as_str().unwrap_or_default().to_owned())
}

fn is(status: u16, code: &str) -> (u16, String) {
    (status, code.to_owned())
}

#[tokio::test]
async fn a_request_is_passed_on_in_the_name_of_who_is_signed_in() {
    let trial = signed_in().await;
    let answer = trial
        .ask(Method::POST, "/api/v1/appointments/7/Arrive?A=1", |headers| {
            headers.insert("idempotency-key", "k1".parse().expect("a value"));
            headers.insert("openpms-signer", "somebody".parse().expect("a value"));
            headers.insert("authorization", "Bearer mine".parse().expect("a value"));
        })
        .await;
    assert_eq!(answer.status(), StatusCode::OK);
    assert_eq!(answer.headers()["etag"], "\"2\"");
    assert_eq!(answer.headers()["openpms-as-of"], "a-5");
    assert_eq!(answer.headers()["cache-control"], "no-store");
    assert!(answer.headers().contains_key("openpms-request") && answer.headers().contains_key("content-security-policy"));
    for not in ["x-of-the-api", "set-cookie"] {
        assert!(!answer.headers().contains_key(not), "{not}");
    }
    let (method, address, token, names) = trial.requests().pop().expect("the API was asked");
    assert_eq!((method.as_str(), address.as_str(), token.as_str()), ("POST", "/api/v1/appointments/7/Arrive?A=1", "Bearer t0"));
    assert!(names.contains(&"idempotency-key".to_owned()));
    for not in ["cookie", "openpms-signer", "openpms-csrf", "openpms-session"] {
        assert!(!names.contains(&not.to_owned()), "{not}");
    }
}

#[tokio::test]
async fn what_is_not_from_our_page_never_reaches_the_api() {
    let trial = signed_in().await;
    let save = "/api/v1/appointments/7/Arrive";
    let set = |name: &'static str, value: &'static str| move |headers: &mut HeaderMap| drop(headers.insert(name, value.parse().expect("a value")));
    assert_eq!(code(trial.ask(Method::POST, save, set("openpms-csrf", "wrong")).await).await, is(403, "csrf_failed"));
    assert_eq!(code(trial.ask(Method::POST, save, set("sec-fetch-site", "cross-site")).await).await, is(403, "csrf_failed"));
    assert_eq!(code(trial.ask(Method::POST, save, set("openpms-session", "older")).await).await, is(409, "another_user"));
    assert_eq!(code(trial.ask(Method::POST, save, set("cookie", "a=b")).await).await, is(401, "not_signed_in"));
    assert_eq!(code(trial.ask(Method::POST, save, set("host", "evil.example.com")).await).await, is(421, "unknown_name"));
    assert_eq!(code(trial.ask(Method::GET, "/api/v1/auth/me", |h| drop(h.remove("openpms-session"))).await).await, is(409, "another_user"));
    for address in ["/api/v1/auth/sessions", "/api/v1/auth/clients", "/api/v1/appointments/7/Arrive/", "/api/v2/auth/me", "/app/other"] {
        assert_eq!(code(trial.ask(Method::POST, address, |_| ()).await).await, is(404, "operation_not_allowed"), "{address}");
    }
    assert!(trial.requests().is_empty());
}

#[tokio::test]
async fn an_old_browser_shows_where_it_comes_from() {
    let trial = signed_in().await;
    for (origin, status) in [("https://pms.example.com", 200), ("https://evil.example.com", 403)] {
        let answer = trial.ask(Method::POST, "/api/v1/appointments/7/Arrive", |headers| {
            headers.remove("sec-fetch-site");
            headers.insert("origin", origin.parse().expect("a value"));
        });
        assert_eq!(answer.await.status().as_u16(), status, "{origin}");
    }
}

#[tokio::test]
async fn a_token_that_is_too_old_is_renewed_and_nobody_notices() {
    let trial = signed_in().await;
    trial.made.lock().expect("no test panics while it holds this").stale = true;
    let answers = futures_util::future::join_all((0..5).map(|_| trial.ask(Method::GET, "/api/v1/auth/me", |_| ()))).await;
    assert!(answers.iter().all(|answer| answer.status() == StatusCode::OK));
    assert_eq!(trial.requests().last().expect("the API was asked").2, "Bearer t1");
}

#[tokio::test]
async fn the_end_of_a_session_says_how_it_ended() {
    let trial = signed_in().await;
    trial.made.lock().expect("no test panics while it holds this").ended = Some("Idle");
    let problem = content(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await).await;
    assert_eq!((problem["code"].as_str(), problem["EndedReason"].as_str()), (Some("session_ended"), Some("Idle")));
    let problem = content(trial.ask(Method::GET, "/app/session", |_| ()).await).await;
    assert_eq!(problem["EndedReason"], "Idle");
}

#[tokio::test]
async fn the_page_learns_who_is_signed_in_and_signs_out() {
    let trial = signed_in().await;
    let session = content(trial.ask(Method::GET, "/app/session", |headers| drop(headers.remove("openpms-session"))).await).await;
    assert_eq!(
        (&session["SessionId"], &session["User"]["UserName"], &session["IdleMinutes"]),
        (&json!(trial.session), &json!("Front Desk"), &json!(20))
    );
    assert!(!session.to_string().contains("t0"), "no token of the API reaches the page");
    let answer = trial.ask(Method::POST, "/app/signout", |_| ()).await;
    assert_eq!(answer.status(), StatusCode::NO_CONTENT);
    assert!(answer.headers()["set-cookie"].to_str().expect("text").contains("Max-Age=0"));
    assert_eq!(code(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await).await, is(401, "session_ended"));
}

#[tokio::test]
async fn a_window_hears_changes_and_the_end() {
    let trial = signed_in().await;
    let foreign = trial.ask(Method::GET, "/app/events?Session=older", |_| ()).await;
    assert_eq!(code(foreign).await, is(409, "another_user"));
    let answer = trial.ask(Method::GET, &format!("/app/events?Session={}", trial.session), |_| ()).await;
    assert_eq!(answer.headers()["content-type"], "text/event-stream");
    let mut pieces = answer.into_body().into_data_stream();
    let mut heard = String::new();
    let all = async {
        while let Some(Ok(piece)) = pieces.next().await {
            heard.push_str(&String::from_utf8_lossy(&piece));
            if heard.contains("event: change") {
                trial.app.sessions.all()[0].end("SignedOut");
            }
        }
    };
    timeout(Duration::from_secs(10), all).await.expect("the stream ends with the session");
    assert!(heard.contains("id: 0-6") && heard.contains(r#"{"EventNum":6,"Type":"appointment.updated"}"#), "{heard}");
    assert!(heard.contains(r#""EndedReason":"SignedOut""#), "{heard}");
}

#[tokio::test]
async fn too_much_is_refused_and_the_rest_is_the_page() {
    let trial = signed_in().await;
    let mut request = Request::post("/api/v1/appointments/SaveEdit").body(Body::from(vec![b'1'; (2 << 20) + 1])).expect("a valid request");
    for (name, value) in [
        ("host", "pms.example.com"),
        ("cookie", &trial.cookie),
        ("sec-fetch-site", "same-origin"),
        ("openpms-session", &trial.session),
        ("openpms-csrf", &trial.csrf),
    ] {
        request.headers_mut().insert(name, value.parse().expect("a value"));
    }
    assert_eq!(code(routes(&trial.app).oneshot(request).await.expect("an answer")).await, is(413, "too_large"));
    let health = trial.ask(Method::GET, "/healthz", |headers| drop(headers.insert("host", "127.0.0.1".parse().expect("a value")))).await;
    assert_eq!(health.status(), StatusCode::OK);
    assert_eq!(trial.ask(Method::POST, "/patients/912/account", |_| ()).await.status(), StatusCode::METHOD_NOT_ALLOWED);
}

/// The same people, before an API at another address.
async fn before(address: &str) -> Trial {
    let trial = signed_in().await;
    let app = App {
        api: Api::plain(address, SHORT),
        sessions: Arc::clone(&trial.app.sessions),
        operations: crate::Operations::listed(),
        names: trial.app.names.clone(),
    };
    Trial { app: Arc::new(app), ..trial }
}

async fn read_and_save(trial: &Trial) -> [(u16, String); 2] {
    let read = trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await;
    let save = trial.ask(Method::POST, "/api/v1/appointments/7/Arrive", |_| ()).await;
    [code(read).await, code(save).await]
}

#[tokio::test]
async fn an_api_that_refuses_connections_was_asked_nothing() {
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let address = listener.local_addr().expect("an address");
    drop(listener);
    let trial = before(&format!("http://{address}")).await;
    assert_eq!(read_and_save(&trial).await, [is(502, "api_unreachable"), is(502, "api_unreachable")]);
}

#[tokio::test]
async fn an_api_with_which_no_connection_comes_about_was_asked_nothing() {
    // It never accepts, so the TLS of the connection is never answered.
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("https://{}", listener.local_addr().expect("an address"))).await;
    let both = timeout(SHORT.answer, read_and_save(&trial)).await.expect("the limit for connecting, and not the one for an answer");
    assert_eq!(both, [is(502, "api_unreachable"), is(502, "api_unreachable")]);
}

#[tokio::test]
async fn a_save_whose_answer_is_lost_is_in_doubt() {
    // The request goes out, and no answer comes.
    let silent = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("http://{}", silent.local_addr().expect("an address"))).await;
    assert_eq!(read_and_save(&trial).await, [is(504, "api_timeout"), is(504, "save_in_doubt")]);

    // The connection breaks after the request.
    let breaking = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let trial = before(&format!("http://{}", breaking.local_addr().expect("an address"))).await;
    tokio::spawn(async move {
        while let Ok((mut stream, _)) = breaking.accept().await {
            let _ = stream.read(&mut [0; 4096]).await;
        }
    });
    assert_eq!(read_and_save(&trial).await, [is(502, "api_unreachable"), is(502, "save_in_doubt")]);
}

#[tokio::test]
async fn a_stream_that_falls_silent_is_begun_again_where_it_stopped() {
    let asked = Arc::new(Mutex::new(Vec::new()));
    let seen = Arc::clone(&asked);
    let stream = move |headers: HeaderMap| {
        let after = headers.get("last-event-id").and_then(|value| value.to_str().ok()).map(str::to_owned);
        seen.lock().expect("no test panics while it holds this").push(after);
        // Two messages, and then nothing, without an end.
        let first = futures_util::stream::iter([Ok::<_, std::convert::Infallible>(EVENTS)]);
        async { ([(header::CONTENT_TYPE, "text/event-stream")], Body::from_stream(first.chain(futures_util::stream::pending()))) }
    };
    let listener = TcpListener::bind("127.0.0.1:0").await.expect("a free port");
    let api = Api::plain(&format!("http://{}", listener.local_addr().expect("an address")), SHORT);
    tokio::spawn(async move { axum::serve(listener, Router::new().route("/api/v1/events", get(stream))).await });
    let issued: Issued = serde_json::from_value(tokens(0)).expect("as the API writes it");
    let user = SignInUser { user_num: 3, user_name: "Front Desk".into() };
    let _session = Arc::new(crate::Sessions::default()).add(crate::sessions::Session::new(user, "192.0.2.7".into(), &issued), &api);
    let twice = async {
        while asked.lock().expect("no test panics while it holds this").len() < 2 {
            tokio::time::sleep(Duration::from_millis(50)).await;
        }
    };
    timeout(Duration::from_secs(10), twice).await.expect("the stream is opened again");
    assert_eq!(asked.lock().expect("no test panics while it holds this")[..2], [None, Some("6".to_owned())]);
}
