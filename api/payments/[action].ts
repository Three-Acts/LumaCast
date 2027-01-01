import { createPaymentsHandler } from "@three-acts/sdk/payments";
import payments from "../../src/payments.js";

export default { fetch: createPaymentsHandler(payments, process.env) };
