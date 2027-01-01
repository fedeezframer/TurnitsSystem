import test from "node:test";
import assert from "node:assert/strict";
import { cardRejectionDetail } from "./card-rejection.js";
test("documented rejection details are reported without provider payloads", () => {
  for (const code of ["cc_rejected_insufficient_amount","cc_rejected_duplicated_payment","cc_rejected_3ds_mandatory","cc_rejected_high_risk"]) {
    const result=cardRejectionDetail({id:198599754204,status_detail:code,token:"SECRET",payer:{email:"private@example.com"}});
    assert.equal(result.code,code);
    assert.equal(result.paymentId,"198599754204");
    assert.doesNotMatch(JSON.stringify(result), /SECRET|private@example.com/);
  }
});
test("unknown or malicious values use safe fallback", () => {
  for (const code of ["__proto__","constructor","private@example.com",null]) {
    const result=cardRejectionDetail({id:"private-token",status_detail:code});
    assert.equal(result.code,"unknown");
    assert.equal(result.paymentId,null);
    assert.doesNotMatch(JSON.stringify(result), /private/);
  }
});
