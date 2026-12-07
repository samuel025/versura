package versura_test

import (
	"chain"
	"testing"

	"gno.land/p/nt/uassert/v0"
	versura "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5"
)

// Coins attached to a call that takes none would stay in the realm for good, so the call must fail.
func TestCallsThatTakeNoCoinsRefuseThem(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1}})
	const msg = "versura: this call takes no coins"
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.AddProject(cross(cur), 1, "x", "", payC) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.AddCurator(cross(cur), 1, payC) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.ApproveProject(cross(cur), 1, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.ListWallets(cross(cur), 1, "") })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.Finalize(cross(cur), 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.Distribute(cross(cur), 1, 0) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.RefundRemainder(cross(cur), 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.SetSubmissionBond(cross(cur), 1, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.RejectProject(cross(cur), 1, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.ClaimBond(cross(cur), 1, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.CancelRound(cross(cur), 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.ClaimDonation(cross(cur), 1, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.SetReviewWindow(cross(cur), 1, 1) })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.ReduceWeight(cross(cur), 1, payC, 0, "r") })
	uassert.AbortsWithMessage(t, cur, msg, func() { versura.ReplyToCut(cross(cur), 1, "r") })
	testing.SetOriginSend(nil)
}
