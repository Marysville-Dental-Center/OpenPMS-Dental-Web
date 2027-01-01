// SPDX-License-Identifier: AGPL-3.0-or-later
//! A second person who signs, and a browser in a patient's hands.

use super::*;
use crate::signers;

const SIGN: &str = "/api/v1/treatplans/4/Sign";
const TICKET: &str = "Negotiate YW5uYUBFWEFNUExFLlRFU1Q=";

/// What was handed over in these tests: plan 4 to sign, with one file to look at.
const HANDED: &str = r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"}],"Reads":["/documents/1/File?Size=2"]}"#;

fn json_body(headers: &mut HeaderMap) {
    headers.insert("content-type", "application/json".parse().expect("a value"));
}

impl Trial {
    fn made<T>(&self, look: impl FnOnce(&mut Asked) -> T) -> T {
        look(&mut self.made.lock().expect("no test panics while it holds this"))
    }

    async fn second(&self, body: &'static str) -> Response {
        self.ask_with(Method::POST, "/app/signers", body, json_body).await
    }

    /// A second person who has signed in: their number.
    async fn signer(&self) -> String {
        let answer = self.second(r#"{"UserName":"anna","Password":"right"}"#).await;
        assert_eq!(answer.status(), StatusCode::OK);
        assert!(!answer.headers().contains_key("set-cookie"), "the one who is signed in stays so");
        let said = content(answer).await;
        assert_eq!(said["User"], json!({ "UserNum": 4, "UserName": "Anna" }));
        assert!(!said.to_string().contains("s4"), "no token of the API reaches the page");
        said["SignerId"].as_str().expect("a number").to_owned()
    }

    async fn sign(&self, by: &[(&'static str, &str)]) -> Response {
        let set = |headers: &mut HeaderMap| {
            for (name, value) in by {
                headers.insert(*name, value.parse().expect("a value"));
            }
        };
        self.ask(Method::POST, SIGN, set).await
    }

    async fn closed(&self) {
        let told = async {
            while self.made(|asked| asked.closed.is_empty()) {
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        };
        timeout(Duration::from_secs(5), told).await.expect("the API is told that the session is over");
        assert_eq!(self.made(|asked| asked.closed.clone()), ["Bearer s4"]);
    }

    async fn hand_over(&self, body: &'static str) -> Response {
        self.ask_with(Method::POST, "/app/hand", body, json_body).await
    }

    /// Somebody of the staff signs in on the form, in the browser with these cookies.
    async fn type_in(&self, cookies: &str) -> Response {
        let set = |headers: &mut HeaderMap| {
            json_body(headers);
            headers.insert("cookie", cookies.parse().expect("a value"));
            headers.insert("openpms-csrf", "signin".parse().expect("a value"));
        };
        self.ask_with(Method::POST, "/app/signin", r#"{"UserName":"anna","Password":"right"}"#, set).await
    }

    /// Whether the browser with these cookies is offered the Windows account, and what it gets for showing one.
    async fn windows(&self, cookies: &str) -> (bool, StatusCode) {
        let cookie = |headers: &mut HeaderMap| drop(headers.insert("cookie", cookies.parse().expect("a value")));
        let ways = content(self.ask(Method::GET, "/app/signin", cookie).await).await;
        assert!(ways["Ways"].as_array().is_some_and(|all| all.contains(&json!("Form"))), "name and password are never refused");
        let shown = |headers: &mut HeaderMap| {
            cookie(headers);
            headers.insert("openpms-csrf", "signin".parse().expect("a value"));
            headers.insert("authorization", TICKET.parse().expect("a value"));
        };
        let is_offered = ways["Ways"].as_array().is_some_and(|all| all.contains(&json!("Windows")));
        (is_offered, self.ask(Method::GET, "/app/signin/windows", shown).await.status())
    }
}

#[tokio::test]
async fn a_second_person_signs_one_save() {
    let trial = signed_in().await;
    assert_eq!(content(trial.ask(Method::GET, "/app/signin", |_| ()).await).await["HasSigners"], true);
    assert_eq!(code(trial.second(r#"{"UserName":"anna","Password":"wrong"}"#).await).await, is(401, "sign_in_failed"));
    let id = trial.signer().await;

    // Refused, and in doubt: the same person can save again.
    trial.made(|asked| asked.sign_answers = vec![422, 504]);
    for status in [422, 504, 200] {
        let answer = trial.sign(&[("openpms-sign-as-2", &id), ("openpms-signer", "Bearer mine"), ("openpms-signer2", "Bearer mine")]).await;
        assert_eq!(answer.status().as_u16(), status);
    }
    assert!(trial.made(|asked| asked.signed.iter().all(|one| *one == [None, Some("Bearer s4".into()), None])));
    trial.closed().await;
    assert_eq!(code(trial.sign(&[("openpms-sign-as", &id)]).await).await, is(403, "signer_ended"));
    assert_eq!(trial.made(|asked| asked.signed.len()), 3, "it didn't go out");
    // Who is signed in goes on.
    assert_eq!(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await.status(), StatusCode::OK);
}

#[tokio::test]
async fn a_second_person_can_go_again_and_belongs_to_one_session() {
    let trial = signed_in().await;
    let id = trial.signer().await;
    let named = |headers: &mut HeaderMap| drop(headers.insert("openpms-sign-as", id.parse().expect("a value")));
    assert_eq!(code(trial.ask(Method::GET, "/api/v1/auth/me", named).await).await, is(400, "signer_not_taken"));
    let forged = trial.ask_with(Method::POST, "/app/signers", r#"{"UserName":"anna","Password":"right"}"#, |headers| {
        json_body(headers);
        headers.insert("openpms-csrf", "signin".parse().expect("a value"));
    });
    assert_eq!(code(forged.await).await, is(403, "csrf_failed"));

    let other = signed_in().await;
    assert_eq!(code(other.sign(&[("openpms-sign-as", &id)]).await).await, is(403, "signer_ended"));
    for _ in 0..2 {
        assert_eq!(trial.ask(Method::DELETE, &format!("/app/signers/{id}"), |_| ()).await.status(), StatusCode::NO_CONTENT);
    }
    trial.closed().await;
    assert_eq!(code(trial.sign(&[("openpms-sign-as", &id)]).await).await, is(403, "signer_ended"));

    for _ in 0..3 {
        trial.signer().await;
    }
    assert_eq!(code(trial.second(r#"{"UserName":"anna","Password":"right"}"#).await).await, is(409, "too_many_signers"));
}

#[tokio::test]
async fn a_second_person_ends_with_the_session_and_after_a_while() {
    let trial = signed_in().await;
    let session = Arc::clone(&trial.app.sessions.all()[0]);
    let anna = api_client::SignInUser { user_num: 2, user_name: "anna".into() };
    let id = signers::keep(&session, &trial.app.api, "s4", anna, Duration::from_millis(50)).expect("there is a place");
    trial.closed().await;
    assert_eq!(code(trial.sign(&[("openpms-sign-as", &id)]).await).await, is(403, "signer_ended"));

    let trial = signed_in().await;
    trial.signer().await;
    trial.app.sessions.all()[0].end("Idle");
    trial.closed().await;
}

#[tokio::test]
async fn wrong_passwords_count_together_wherever_they_are_typed() {
    let trial = signed_in().await;
    for _ in 0..20 {
        assert_eq!(code(trial.second(r#"{"UserName":"nobody","Password":"guess"}"#).await).await, is(401, "sign_in_failed"));
    }
    assert_eq!(code(trial.second(r#"{"UserName":"anna","Password":"right"}"#).await).await, is(429, "too_many_tries"));
    assert_eq!(code(trial.sign_in(json!({ "UserName": "anna", "Password": "right" })).await).await, is(429, "too_many_tries"));
}

#[tokio::test]
async fn in_hand_only_the_paper_and_its_save_are_answered() {
    let trial = signed_in().await;
    let before = content(trial.ask(Method::GET, "/app/session", |_| ()).await).await;
    assert_eq!((&before["CanHandOver"], &before["InHand"]), (&json!(true), &json!(false)));
    let signer = trial.signer().await;
    let stream = trial.ask(Method::GET, &format!("/app/events?Session={}", trial.session), |_| ()).await;

    let handed = trial.hand_over(HANDED).await;
    assert_eq!(handed.status(), StatusCode::OK);
    let mark = handed.headers()["set-cookie"].to_str().expect("text").to_owned();
    assert!(mark.starts_with("__Host-in-hand=1; ") && mark.contains("Secure; HttpOnly; SameSite=Strict; Max-Age=43200"), "{mark}");
    assert_eq!(content(handed).await["InHand"], true);

    // Each window hears of it, and its stream is over.
    let heard = timeout(Duration::from_secs(5), to_bytes(stream.into_body(), 1 << 20)).await.expect("the stream ends").expect("all of it");
    assert!(String::from_utf8_lossy(&heard).contains(r#"{"Is":"InHand"}"#));

    // A page that was loaded anew, another tab and another program have the same cookie, and so the same answers.
    let session = content(trial.ask(Method::GET, "/app/session", |headers| drop(headers.remove("openpms-session"))).await).await;
    assert_eq!((&session["InHand"], &session["SessionId"]), (&json!(true), &json!(trial.session)));
    let asked = trial.requests().len();
    let events = format!("/app/events?Session={}", trial.session);
    for (method, address) in [
        (Method::GET, "/api/v1/auth/me"),
        (Method::GET, "/api/v1/documents/1/File"),
        (Method::GET, "/api/v1/documents/1/File?Size=3"),
        (Method::GET, "/api/v1/documents/4/File?Size=2"),
        (Method::POST, "/api/v1/treatplans/5/Sign"),
        (Method::POST, "/api/v1/treatplans/4/Sign?A=1"),
        (Method::POST, "/api/v1/appointments/7/Arrive"),
        (Method::POST, "/api/v1/patients/Search"),
        (Method::GET, "/app/images/1/Full"),
        (Method::GET, "/app/images/1/Small"),
        (Method::GET, &events),
        (Method::POST, "/app/signers"),
        (Method::POST, "/app/hand"),
    ] {
        let body = match address {
            "/app/signers" => r#"{"UserName":"anna","Password":"right"}"#,
            "/app/hand" => HANDED,
            _ => "{}",
        };
        let answer = trial.ask_with(method.clone(), address, body, json_body).await;
        assert_eq!(code(answer).await, is(403, "in_hand"), "{method} {address}");
    }
    assert_eq!(trial.requests().len(), asked, "none of it came to the API");
    assert_eq!(trial.ask(Method::GET, "/api/v1/documents/1/File?Size=2", |_| ()).await.status(), StatusCode::OK);

    // Who was to sign beside the staff is gone, and no screen comes with the save.
    assert_eq!(code(trial.sign(&[("openpms-sign-as", &signer)]).await).await, is(403, "signer_ended"));
    assert_eq!(trial.sign(&[("openpms-screen", "getFamilyModule?PatNum=912")]).await.status(), StatusCode::OK);
    assert_eq!(trial.made(|asked| asked.signed.clone()), [[None, None, None]]);
    // It is done once.
    assert_eq!(code(trial.sign(&[]).await).await, is(403, "in_hand"));
}

#[tokio::test]
async fn in_hand_a_save_is_done_only_when_an_answer_says_so() {
    let trial = signed_in().await;
    assert_eq!(trial.hand_over(HANDED).await.status(), StatusCode::OK);
    let save = async |key: &'static str, body: &'static str| {
        let set = |headers: &mut HeaderMap| drop(headers.insert("idempotency-key", key.parse().expect("a value")));
        trial.ask_with(Method::POST, SIGN, body, set).await
    };
    // Refused, so it isn't done, and another one may come.
    trial.made(|asked| asked.sign_answers = vec![412, 422, 0, 409]);
    assert_eq!(save("k1", r#"{"A":1}"#).await.status().as_u16(), 412);
    assert_eq!(save("k2", r#"{"A":2}"#).await.status().as_u16(), 422);
    // No answer: from now on only the very same.
    assert_eq!(code(save("k3", r#"{"A":3}"#).await).await, is(504, "save_in_doubt"));
    for (key, body) in [("k4", r#"{"A":3}"#), ("k3", r#"{"A":4}"#)] {
        assert_eq!(code(save(key, body).await).await, is(403, "in_hand"), "{key} {body}");
    }
    assert_eq!(code(trial.sign(&[]).await).await, is(403, "in_hand"), "nor one without a key");
    assert_eq!(save("k3", r#"{"A":3}"#).await.status().as_u16(), 409);
    assert_eq!(save("k3", r#"{"A":3}"#).await.status().as_u16(), 200);
    assert_eq!(code(save("k3", r#"{"A":3}"#).await).await, is(403, "in_hand"));
    assert_eq!(trial.made(|asked| asked.signed.len()), 5);
}

#[tokio::test]
async fn only_what_the_page_may_ask_is_handed_over() {
    let trial = signed_in().await;
    for body in [
        r#"{"Saves":[{"Method":"GET","Address":"/auth/me"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/auth/sessions"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/patients/Search"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/documents/Files"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"}],"Reads":["/events"]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"}],"Reads":["/treatplans/4/Sign"]}"#,
        r#"{"Saves":[{"Method":"","Address":""}]}"#,
        r#"{"Saves":[]}"#,
    ] {
        assert_eq!(code(trial.hand_over(body).await).await, is(400, "not_to_hand_over"), "{body}");
    }
    // Of another form altogether, and no JSON: refused in the one form that the page reads.
    for (body, status) in [(r#"{"Save":{"Method":"POST","Address":"/treatplans/4/Sign"}}"#, 422), ("{", 400)] {
        assert_eq!(code(trial.hand_over(body).await).await, is(status, "bad_request"), "{body}");
    }
    assert_eq!(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await.status(), StatusCode::OK, "it isn't in hand");
    assert_eq!(trial.windows("a=b").await, (true, StatusCode::OK), "nor is its address");
}

#[tokio::test]
async fn it_comes_back_with_name_and_password() {
    let mut trial = signed_in().await;
    assert_eq!(trial.hand_over(HANDED).await.status(), StatusCode::OK);
    let held = format!("{}; __Host-in-hand=1", trial.cookie);
    assert_eq!(trial.windows(&held).await, (false, StatusCode::FORBIDDEN));

    // Given back: the session is over, and the browser is still held.
    assert_eq!(trial.ask(Method::POST, "/app/signout", |_| ()).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(code(trial.sign(&[]).await).await, is(401, "session_ended"));
    for cookies in ["__Host-in-hand=1", &held] {
        assert_eq!(trial.windows(cookies).await, (false, StatusCode::FORBIDDEN));
    }
    // Another browser at the same address: only the Windows account isn't taken.
    assert_eq!(trial.windows("a=b").await, (false, StatusCode::FORBIDDEN));
    // At another address the mark counts, and nothing else.
    trial.from = [192, 0, 2, 10];
    assert_eq!(trial.windows("__Host-in-hand=1").await, (false, StatusCode::FORBIDDEN));
    assert_eq!(trial.windows("a=b").await, (true, StatusCode::OK));

    trial.from = [192, 0, 2, 9];
    let back = trial.type_in(&held).await;
    assert_eq!(back.status(), StatusCode::OK);
    let cookies: Vec<_> = back.headers().get_all("set-cookie").iter().map(|one| one.to_str().expect("text").to_owned()).collect();
    assert!(cookies.iter().any(|one| one.starts_with("__Host-in-hand=") && one.ends_with("Max-Age=0")), "{cookies:?}");
    assert_eq!(content(back).await["InHand"], false);
    assert_eq!(trial.windows("a=b").await, (true, StatusCode::OK));
}

#[tokio::test]
async fn neither_its_end_nor_a_restart_opens_it() {
    let trial = signed_in().await;
    assert_eq!(trial.hand_over(HANDED).await.status(), StatusCode::OK);
    trial.app.sessions.all()[0].end("Idle");
    assert_eq!(code(trial.ask(Method::GET, "/app/session", |_| ()).await).await, is(401, "session_ended"));
    assert_eq!(trial.windows(&trial.cookie).await, (false, StatusCode::FORBIDDEN));

    // A server that has begun anew knows neither the session nor the address.
    let fresh = signed_in().await;
    let held = format!("{}; __Host-in-hand=1", trial.cookie);
    let cookie = |headers: &mut HeaderMap| drop(headers.insert("cookie", held.parse().expect("a value")));
    assert_eq!(code(fresh.ask(Method::GET, "/app/session", cookie).await).await, is(401, "not_signed_in"));
    assert_eq!(fresh.windows(&held).await, (false, StatusCode::FORBIDDEN));
    assert_eq!(fresh.type_in(&held).await.status(), StatusCode::OK);
}

#[tokio::test]
async fn of_several_saves_one_is_done() {
    let trial = signed_in().await;
    let two = r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"},{"Method":"POST","Address":"/treatplans/5/Sign"}]}"#;
    assert_eq!(trial.hand_over(two).await.status(), StatusCode::OK);
    let save = async |plan: u32, key: &'static str| {
        let set = |headers: &mut HeaderMap| drop(headers.insert("idempotency-key", key.parse().expect("a value")));
        trial.ask(Method::POST, &format!("/api/v1/treatplans/{plan}/Sign"), set).await
    };
    // Refused: either may come next. In doubt: only the same.
    trial.made(|asked| asked.sign_answers = vec![412, 0]);
    assert_eq!(save(4, "k1").await.status().as_u16(), 412);
    assert_eq!(code(save(5, "k2").await).await, is(504, "save_in_doubt"));
    assert_eq!(code(save(4, "k2").await).await, is(403, "in_hand"), "the other one is closed meanwhile");
    assert_eq!(save(5, "k2").await.status(), StatusCode::OK);
    for plan in [4, 5] {
        assert_eq!(code(save(plan, "k3").await).await, is(403, "in_hand"));
    }

    let trial = signed_in().await;
    let six = r#"{"Saves":[{"Method":"POST","Address":"/treatplans/1/Sign"},{"Method":"POST","Address":"/treatplans/2/Sign"},{"Method":"POST","Address":"/treatplans/3/Sign"},{"Method":"POST","Address":"/treatplans/4/Sign"},{"Method":"POST","Address":"/treatplans/5/Sign"},{"Method":"POST","Address":"/treatplans/6/Sign"}]}"#;
    assert_eq!(code(trial.hand_over(six).await).await, is(400, "not_to_hand_over"));
}

#[tokio::test]
async fn a_form_is_held_to_its_record() {
    let trial = signed_in().await;
    // What isn't on the lists, and a form that no body holds to one record.
    for body in [
        r#"{"Saves":[{"Method":"POST","Address":"/sheets/Save"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/sheets/Save","Body":{"InKiosk":true}}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/sheets/Save","Body":{"SheetNum":null,"InKiosk":true}}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/sheets/Save","Body":{"SheetNum":71,"InKiosk":false}}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/appointments/7/Arrive"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"}],"Reads":["/auth/me"]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"}],"Reads":["/patients/912/Forms"]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/treatplans/4/Sign"}],"Reads":["/commlogs?PatNum=912"]}"#,
    ] {
        assert_eq!(code(trial.hand_over(body).await).await, is(400, "not_to_hand_over"), "{body}");
    }

    let sheet = r#"{"Saves":[{"Method":"POST","Address":"/sheets/Save","Body":{"SheetNum":71}}],"Reads":["/sheets/71/Whole"]}"#;
    assert_eq!(trial.hand_over(sheet).await.status(), StatusCode::OK);
    let asked = trial.requests().len();
    let save = async |body: &'static str| trial.ask_with(Method::POST, "/api/v1/sheets/Save", body, json_body).await;
    for body in [
        r#"{"SheetNum":72,"InKiosk":true,"Sheet":{}}"#,
        r#"{"SheetNum":71,"InKiosk":false,"Sheet":{}}"#,
        r#"{"InKiosk":true,"Sheet":{}}"#,
        r#"{"SheetNum":"71","InKiosk":true,"Sheet":{}}"#,
        r#"{"SheetNum":71,"InKiosk":true,"SheetNum":72,"Sheet":{}}"#,
        r#"{"SheetNum":71,"InKiosk":true,"Sheet":{"PatNum":913}}"#,
        r#"{"SheetNum":71,"InKiosk":true,"Sheet":{"IsDeleted":true}}"#,
        "",
    ] {
        assert_eq!(code(save(body).await).await, is(403, "in_hand"), "{body}");
    }
    for body in ["[]", "{"] {
        assert_eq!(code(save(body).await).await, is(400, "malformed_body"), "{body}");
    }
    assert_eq!(trial.requests().len(), asked, "none of it came to the API");

    assert_eq!(save(r#"{"SheetNum":72,"Fields":[{"XPos":10.35}],"SheetNum":71,"Sheet":{}}"#).await.status(), StatusCode::OK);
    let sent = json!({ "SheetNum": 71, "InKiosk": true, "Sheet": {}, "Fields": [{ "XPos": 10.35 }] });
    assert_eq!(trial.made(|asked| asked.settled.clone()), [sent], "what was looked at is what goes on, with the word that a patient has it");
    assert_eq!(code(save(r#"{"SheetNum":71,"InKiosk":true,"Sheet":{}}"#).await).await, is(403, "in_hand"));
}

#[tokio::test]
async fn of_two_forms_the_body_says_which() {
    let trial = signed_in().await;
    let two = r#"{"Saves":[{"Method":"POST","Address":"/sheets/Save","Body":{"SheetNum":71,"InKiosk":true,"Sheet":{"PatNum":912}}},{"Method":"POST","Address":"/sheets/Save","Body":{"SheetNum":72,"InKiosk":true}}]}"#;
    assert_eq!(trial.hand_over(two).await.status(), StatusCode::OK);
    let save = async |body: &'static str| trial.ask_with(Method::POST, "/api/v1/sheets/Save", body, json_body).await;
    // Of an object only what is named has to be so, and what is named may be sent.
    assert_eq!(code(save(r#"{"SheetNum":71,"InKiosk":true,"Sheet":{"PatNum":913}}"#).await).await, is(403, "in_hand"));
    assert_eq!(code(save(r#"{"SheetNum":72,"InKiosk":true,"Sheet":{"PatNum":912}}"#).await).await, is(403, "in_hand"));
    assert_eq!(save(r#"{"SheetNum":71,"InKiosk":true,"Sheet":{"PatNum":912,"Description":"A"}}"#).await.status(), StatusCode::OK);
    assert_eq!(code(save(r#"{"SheetNum":72,"InKiosk":true}"#).await).await, is(403, "in_hand"), "one of them, and once");
}

const EFORM: &str = r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":81}}]}"#;

#[tokio::test]
async fn an_eform_takes_a_patients_answers_and_nothing_else() {
    let trial = signed_in().await;
    for body in [
        r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save"}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":null}}]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":81}}],"Reads":["/eforms/81/Whole"]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":81}}],"Reads":["/documents/1/File?Size=2"]}"#,
        r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":81}},{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":82}}]}"#,
        r#"{"Saves":[{"Method":"DELETE","Address":"/eforms/81"}]}"#,
    ] {
        assert_eq!(code(trial.hand_over(body).await).await, is(400, "not_to_hand_over"), "{body}");
    }
    assert_eq!(trial.hand_over(EFORM).await.status(), StatusCode::OK);
    for address in ["/api/v1/eforms/81/Whole", "/api/v1/eforms/81"] {
        assert_eq!(code(trial.ask(Method::GET, address, |_| ()).await).await, is(403, "in_hand"), "{address}");
    }

    let asked = trial.requests().len();
    let save = async |body: &'static str| trial.ask_with(Method::POST, "/api/v1/eforms/Save", body, json_body).await;
    for body in [
        r#"{"EFormNum":82,"EForm":{}}"#,
        r#"{"EForm":{}}"#,
        r#"{"EFormNum":81,"EFormNum":82,"EForm":{}}"#,
        r#"{"EFormNum":81,"EForm":{"PatNum":913}}"#,
        r#"{"EFormNum":81,"EForm":{"PatNum":null}}"#,
        r#"{"EFormNum":81,"EForm":{"Description":"A"}}"#,
        r#"{"EFormNum":81,"EForm":[]}"#,
        r#"{"EFormNum":81,"EForm":{"DateTimeSubmitted":{"A":1}}}"#,
        r#"{"EFormNum":81,"EForm":{},"ClearSignatures":true}"#,
        r#"{"EFormNum":81,"EForm":{},"InKiosk":true}"#,
        r#"{"EFormNum":81,"EForm":{},"ClearSignatures":false}"#,
        r#"{"EFormNum":81,"EForm":{},"PatNum":912}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":{"PatNum":913}}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"ValueString":"A"},{"EFormFieldNum":6,"PatNum":913}]}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"IsRequired":false}]}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"Signature":{"Digital":true}}]}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"Signature":{"Strokes":[],"SignerUserNum":4}}]}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"Signature":{"Device":{}}}]}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"Signature":{"Clear":true}}]}"#,
        r#"{"EFormNum":81,"EForm":{},"Fields":[{"EFormFieldNum":5,"ValueString":"A","Signature":{"Strokes":[]}}]}"#,
    ] {
        assert_eq!(code(save(body).await).await, is(403, "in_hand"), "{body}");
    }
    assert_eq!(trial.requests().len(), asked, "none of it came to the API");

    let whole = r#"{"EFormNum":81,"EForm":{"DateTimeSubmitted":"2026-03-02T09:30:00"},"IsMedicationNone":true,"Fields":[{"EFormFieldNum":5,"ValueString":"A"},{"EFormFieldNum":6,"Signature":{"Strokes":[[[1,2],[3,4]]],"BoxWidth":300.5,"BoxHeight":80}}]}"#;
    assert_eq!(save(whole).await.status(), StatusCode::OK);
    assert_eq!(trial.made(|asked| asked.settled.clone()), [serde_json::from_str::<Value>(whole).expect("JSON")]);
    assert_eq!(code(save(whole).await).await, is(403, "in_hand"), "it is signed");
}

#[tokio::test]
async fn an_eform_says_that_a_patient_has_it_where_the_api_knows_that() {
    let of = |features: Value| json!({ "Parts": [{ "Resources": [{ "Path": "/sheets" }, { "Path": "/eforms", "Features": features }] }] });
    for (features, is_said) in [(json!(["Other", "UnfinishedForms"]), true), (json!(["Other"]), false)] {
        let trial = signed_in().await;
        trial.made(|asked| asked.says.insert("/capabilities".into(), of(features)));
        assert_eq!(trial.hand_over(EFORM).await.status(), StatusCode::OK);
        let sent = trial.ask_with(Method::POST, "/api/v1/eforms/Save", r#"{"EFormNum":81,"EForm":{}}"#, json_body).await;
        assert_eq!(sent.status(), StatusCode::OK);
        let whole = if is_said { json!({ "EFormNum": 81, "EForm": {}, "InKiosk": true }) } else { json!({ "EFormNum": 81, "EForm": {} }) };
        assert_eq!(trial.made(|asked| asked.settled.clone()), [whole]);
    }
    // When the API doesn't say what it has, nothing is handed over.
    let trial = signed_in().await;
    trial.made(|asked| asked.breaks = Some("Capabilities"));
    assert_eq!(code(trial.hand_over(EFORM).await).await, is(502, "api_unreachable"));
}

#[tokio::test]
async fn an_eform_that_was_signed_meanwhile_stays_as_it_is() {
    let trial = signed_in().await;
    let signed = r#"{"Saves":[{"Method":"POST","Address":"/eforms/Save","Body":{"EFormNum":83}}]}"#;
    assert_eq!(trial.hand_over(signed).await.status(), StatusCode::OK);
    let save = async |body: &'static str| trial.ask_with(Method::POST, "/api/v1/eforms/Save", body, json_body).await;
    assert_eq!(code(save(r#"{"EFormNum":83,"EForm":{},"Fields":[{"EFormFieldNum":5,"ValueString":"A"}]}"#).await).await, is(409, "signed"));
    assert_eq!(code(save(r#"{"EFormNum":83,"EForm":{},"ClearSignatures":true}"#).await).await, is(403, "in_hand"));
}

#[tokio::test]
async fn a_patient_signs_in_their_own_box() {
    let trial = signed_in().await;
    assert_eq!(trial.hand_over(HANDED).await.status(), StatusCode::OK);
    let sign = async |body: &'static str| trial.ask_with(Method::POST, SIGN, body, json_body).await;
    for body in [r#"{"Practice":{"Strokes":[]}}"#, r#"{"Signer":"Practice","Strokes":[]}"#] {
        assert_eq!(code(sign(body).await).await, is(403, "in_hand"), "{body}");
    }
    assert_eq!(sign(r#"{"Patient":{"Strokes":[]},"ExpectedPatAmt":10.35}"#).await.status(), StatusCode::OK);
}

fn for_so_long(longest: u64, more: u64, times: u32) -> Hands {
    Hands::new(Time { longest: Duration::from_millis(longest), more: Duration::from_millis(more), times })
}

#[tokio::test]
async fn who_reads_long_stays_and_not_for_ever() {
    let trial = before_with(|app| app.hands = for_so_long(300, 0, 2)).await;
    let handed = content(trial.hand_over(HANDED).await).await;
    assert_eq!(handed["CanExtendHand"], false, "it is turned off");
    assert_eq!(trial.ask(Method::POST, "/app/active", |_| ()).await.status(), StatusCode::NO_CONTENT);
    assert_eq!(code(trial.ask(Method::POST, "/app/hand/more", |_| ()).await).await, is(409, "no_more_time"));
    timeout(Duration::from_secs(5), trial.app.sessions.all()[0].over()).await.expect("it ends by itself");
    let ended = content(trial.ask(Method::GET, "/app/session", |_| ()).await).await;
    assert_eq!((&ended["code"], &ended["EndedReason"]), (&json!("session_ended"), &json!("InHand")));
    assert_eq!(trial.windows(&trial.cookie).await, (false, StatusCode::FORBIDDEN), "still held");
}

#[tokio::test]
async fn a_patient_gets_more_time_twice() {
    let trial = before_with(|app| app.hands = for_so_long(600, 120_000, 2)).await;
    let more = async || trial.ask(Method::POST, "/app/hand/more", |_| ()).await;
    assert_eq!(code(more().await).await, is(409, "no_more_time"), "nobody has it in hand");
    let handed = content(trial.hand_over(HANDED).await).await;
    assert_eq!(handed["CanExtendHand"], true);
    let first = content(more().await).await;
    assert!(first["HandEndsAt"].as_str() > handed["HandEndsAt"].as_str() && first["CanExtendHand"] == true, "{handed} {first}");
    tokio::time::sleep(Duration::from_millis(900)).await;
    let now = content(trial.ask(Method::GET, "/app/session", |_| ()).await).await;
    assert_eq!((&now["InHand"], &now["CanExtendHand"]), (&json!(true), &json!(true)), "past its first end");
    let second = content(more().await).await;
    assert!(second["HandEndsAt"].as_str() > first["HandEndsAt"].as_str() && second["CanExtendHand"] == false, "{first} {second}");
    assert_eq!(code(more().await).await, is(409, "no_more_time"));
    // It opens nothing.
    assert_eq!(code(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await).await, is(403, "in_hand"));
}

#[cfg(not(feature = "trial"))]
#[tokio::test]
async fn nothing_is_handed_over_where_nobody_could_take_it_back() {
    let trial = before_with(|app| app.ways.directory = None).await;
    assert_eq!(content(trial.ask(Method::GET, "/app/session", |_| ()).await).await["CanHandOver"], false);
    assert_eq!(code(trial.hand_over(HANDED).await).await, is(400, "not_to_hand_over"));
    assert_eq!(trial.ask(Method::GET, "/api/v1/auth/me", |_| ()).await.status(), StatusCode::OK);
}
