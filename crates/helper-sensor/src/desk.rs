// SPDX-License-Identifier: AGPL-3.0-or-later
//! What the sensor part needs from the computer, so that everything that decides can be tested without one.
use crate::twain::{Call, Rc};
use helper_protocol::pipe::{FromPart, ToPart};
use std::time::Duration;

/// Why waiting for messages has ended.
#[derive(Debug)]
pub enum Woke<M> {
    /// A message of a window. It must go to the source first, and be dispatched if that didn't take it.
    Message(M),
    /// The helper said something.
    Order,
    /// Windows wants the program to end. The code belongs to it.
    Quit(i32),
    /// The time is over, or nothing in particular happened.
    Nothing,
}

/// The TWAIN manager and the messages of Windows, all on the one thread that talks to the source.
pub trait Desk {
    /// A message of a window.
    type Message;

    /// A call to the manager or the source.
    fn call(&mut self, call: Call<'_>) -> Rc;

    /// Shows the source a message, or an empty one of our own. It returns whether the message was the source's, and what the source reports:
    /// [`crate::twain::msg`].
    fn event(&mut self, message: Option<&Self::Message>) -> (Rc, u16);

    /// Waits for the next message, an order or the time, whatever is first. `None` is without a limit.
    fn take(&mut self, wait: Option<Duration>) -> Woke<Self::Message>;

    /// The message is for our own window.
    fn is_own(&self, message: &Self::Message) -> bool;

    /// Gives the message to its window.
    fn dispatch(&mut self, message: &Self::Message);

    /// Says "quit" again, to whoever reads the messages next.
    fn quit_again(&mut self, code: i32);

    /// A clock that only goes forward.
    fn now(&self) -> Duration;

    /// Takes the one lock there is for this source in this Windows session, and holds it until the program ends. False if another program has it.
    fn lock(&mut self, source: &str) -> bool;
}

/// What the helper's side of the pipe gives.
#[derive(Debug)]
pub enum Heard {
    /// Nothing for now.
    Nothing,
    /// An order, and the take it is about.
    Order(u32, ToPart),
    /// The pipe has ended or broken.
    Gone,
}

/// The pipe to the helper. Neither call waits.
pub trait Pipe {
    /// The next order.
    fn next(&mut self) -> Heard;

    /// Says something. If the pipe is gone, nobody hears it.
    fn say(&mut self, take: u32, said: FromPart);
}
