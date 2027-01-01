import text from "../text/forms.json";
import { fill } from "./text";

/** What a visitor can do when an enquiry form can't run. A site may have no contact email. */
export function noScriptHelp(email: string) {
  return email ? fill(text.noScriptEmail, { email }) : text.noScript;
}

export function stalledHelp(email: string) {
  return email ? fill(text.stalledEmail, { email }) : text.stalled;
}
