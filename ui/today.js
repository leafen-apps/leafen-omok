// What day it is where the person is: the day turns at their own midnight, not
// at the server's. Every request says it, and the server takes it as long as
// it is within a day of its own.
import { run as ask } from "./leafen.js";

/** Days counted from a Monday. */
export const today = (now = new Date()) => Math.floor((now.getTime() - now.getTimezoneOffset() * 60000) / 86400000) - 4;
export const run = (action, input) => ask(action, { ...input, today: today() });
