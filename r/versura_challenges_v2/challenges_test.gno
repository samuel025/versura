package challenges_test

import (
	"chain"
	"chain/banker"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
	challenges "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/challenges/v2"
	versura "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5"
	uinit "gno.land/r/sys/users/init"
)

const g = uint64(1_000_000)

var (
	registered bool
	vAddr      = chain.PackageAddress("gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5")
	cAddr      = chain.PackageAddress("gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/challenges/v2")
	organizer  = chain.PackageAddress("gno.land/r/test/organizer")
	teamA      = chain.PackageAddress("gno.land/r/test/teamA")
	teamB      = chain.PackageAddress("gno.land/r/test/teamB")
	sponsor3   = chain.PackageAddress("gno.land/r/test/sponsor3")
	sponsor4   = chain.PackageAddress("gno.land/r/test/sponsor4")
)

func donorAddr(i int) address { return chain.PackageAddress("gno.land/r/test/donor" + strconv.Itoa(i)) }

func balance(a address) uint64 {
	return uint64(banker.NewReadonlyBanker().GetCoins(a).AmountOf("ugnot"))
}

func setup(t *testing.T, rlm realm) {
	if !registered {
		testing.SetHeight(0)
		uinit.RegisterUser(cross(rlm), "orga", organizer)
		for i := 1; i <= 2; i++ {
			uinit.RegisterUser(cross(rlm), "donor"+strconv.Itoa(i), donorAddr(i))
		}
		registered = true
	}
	testing.SetHeight(100)
}

func sendTo(realmAddr address, amount uint64) {
	testing.IssueCoins(realmAddr, chain.Coins{{Denom: "ugnot", Amount: int64(amount)}})
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: int64(amount)}})
}

// Built once (SetRealm only takes effect in the test body, so the loop is inline). In every round only project 1
// (payout teamA) is funded, by two donors, so with no cap it earns the WHOLE 10 GNOT pool as its final match.
var cMet, cNotMet, cOpen, cEdge, cEdgeUp, rMet, rOpen int

func TestAAABuildRounds(cur realm, t *testing.T) {
	setup(t, cur)
	specs := []struct {
		sponsor  address
		bonus    uint64
		minMatch uint64
		finalize bool
	}{
		{sponsor3, 2 * g, 5 * g, true},    // met: the match is 10 GNOT >= 5
		{sponsor4, 1 * g, 50 * g, true},   // not met: 10 GNOT < 50
		{sponsor3, 1 * g, 5 * g, false},   // round still open
		{sponsor3, 1 * g, 10 * g, true},   // exactly the final match: met
		{sponsor4, 1 * g, 10*g + 1, true}, // one ugnot above the final match: not met
	}
	ids := make([]int, len(specs))
	rids := make([]int, len(specs))
	for k, sp := range specs {
		testing.SetHeight(100)
		testing.SetRealm(testing.NewUserRealm(organizer))
		sendTo(vAddr, 10*g)
		rid := versura.CreateRound(cross(cur), "Sponsored", "", "", 200, 100_000, 5*g, 0, true, false, 10000, false, 0)
		testing.SetOriginSend(nil)
		versura.AddProject(cross(cur), rid, "One", "", teamA)
		versura.AddProject(cross(cur), rid, "Two", "", teamB)
		testing.SetRealm(testing.NewUserRealm(sp.sponsor))
		sendTo(cAddr, sp.bonus)
		ids[k] = challenges.CreateChallenge(cross(cur), rid, 1, sp.minMatch)
		for i := 1; i <= 2; i++ {
			testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
			sendTo(vAddr, 1*g)
			versura.Donate(cross(cur), rid, 1)
		}
		if sp.finalize {
			testing.SetHeight(200)
			testing.SetRealm(testing.NewUserRealm(organizer))
			testing.SetOriginSend(nil)
			versura.Finalize(cross(cur), rid)
			versura.Distribute(cross(cur), rid, 10)
		}
		rids[k] = rid
	}
	cMet, cNotMet, cOpen, cEdge, cEdgeUp = ids[0], ids[1], ids[2], ids[3], ids[4]
	rMet, rOpen = rids[0], rids[2]
	testing.SetOriginSend(nil)
}

func TestBonusGoesToTheProjectWhenTheThresholdIsMet(cur realm, t *testing.T) {
	setup(t, cur)
	testing.IssueCoins(cAddr, chain.Coins{{Denom: "ugnot", Amount: int64(2 * g)}}) // the bonus this realm is holding (the test bank resets between tests)
	before := balance(teamA)
	held := balance(cAddr)
	testing.SetRealm(testing.NewUserRealm(donorAddr(2))) // anyone may settle
	testing.SetOriginSend(nil)
	challenges.Settle(cross(cur), cMet)
	uassert.Equal(t, before+2*g, balance(teamA))
	uassert.Equal(t, held-2*g, balance(cAddr)) // exactly the bonus left the realm
	_, _, _, bonus, _, settled, met := challenges.ChallengeInfo(cMet)
	uassert.True(t, settled)
	uassert.True(t, met)
	uassert.Equal(t, 2*g, bonus)
	// once only
	testing.SetRealm(testing.NewUserRealm(donorAddr(2)))
	uassert.AbortsWithMessage(t, cur, "challenges: already settled", func() { challenges.Settle(cross(cur), cMet) })
	uassert.Equal(t, before+2*g, balance(teamA))
}

func TestBonusComesBackWhenTheThresholdIsNotMet(cur realm, t *testing.T) {
	setup(t, cur)
	testing.IssueCoins(cAddr, chain.Coins{{Denom: "ugnot", Amount: int64(1 * g)}})
	before := balance(sponsor4)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	testing.SetOriginSend(nil)
	challenges.Settle(cross(cur), cNotMet)
	uassert.Equal(t, before+1*g, balance(sponsor4)) // the whole bonus, nothing to the project
	_, _, _, _, _, settled, met := challenges.ChallengeInfo(cNotMet)
	uassert.True(t, settled)
	uassert.False(t, met)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	uassert.AbortsWithMessage(t, cur, "challenges: already settled", func() { challenges.Settle(cross(cur), cNotMet) })
}

func TestCannotSettleBeforePayoutOrCreateAfterFinalize(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	uassert.AbortsWithMessage(t, cur, "challenges: the round has not been paid out yet", func() { challenges.Settle(cross(cur), cOpen) })
	// creating on a finalized round is refused
	testing.SetRealm(testing.NewUserRealm(sponsor3))
	sendTo(cAddr, 1*g)
	uassert.AbortsWithMessage(t, cur, "challenges: the round is already finalized", func() { challenges.CreateChallenge(cross(cur), rMet, 1, 1*g) })
	_ = rOpen
}

func TestChallengeInputsAreValidated(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(sponsor3))
	testing.SetOriginSend(nil)
	uassert.AbortsWithMessage(t, cur, "challenges: send the bonus in ugnot", func() { challenges.CreateChallenge(cross(cur), rOpen, 1, 1*g) })
	sendTo(cAddr, 1*g)
	testing.SetRealm(testing.NewUserRealm(sponsor3))
	uassert.AbortsWithMessage(t, cur, "challenges: minMatch must be above 0", func() { challenges.CreateChallenge(cross(cur), rOpen, 1, 0) })
	sendTo(cAddr, 1*g)
	testing.SetRealm(testing.NewUserRealm(sponsor3))
	uassert.AbortsWithMessage(t, cur, "challenges: project not found", func() { challenges.CreateChallenge(cross(cur), rOpen, 9, 1*g) })
	sendTo(cAddr, 1*g)
	testing.SetOriginSend(nil)
	testing.SetRealm(testing.NewUserRealm(sponsor3))
	uassert.AbortsWithMessage(t, cur, "challenges: challenge not found", func() { challenges.Settle(cross(cur), 999) })
}

func TestRealmCallersAreRefused(cur realm, t *testing.T) {
	setup(t, cur)
	sendTo(cAddr, 1*g)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/intruder"))
	uassert.AbortsWithMessage(t, cur, "challenges: only user calls (maketx call) are accepted", func() { challenges.CreateChallenge(cross(cur), rOpen, 1, 1*g) })
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/intruder"))
	uassert.AbortsWithMessage(t, cur, "challenges: only user calls (maketx call) are accepted", func() { challenges.Settle(cross(cur), cOpen) })
}

func TestListingsAndPages(cur realm, t *testing.T) {
	setup(t, cur)
	js := challenges.ChallengesJSON(rOpen)
	uassert.True(t, strings.Contains(js, "\"settled\":false"))
	page := challenges.Render("round/" + strconv.Itoa(rMet))
	uassert.True(t, strings.Contains(page, "paid to the project"))
	uassert.True(t, strings.Contains(challenges.Render(""), "weighted match, not a raw head count"))
}

func TestThresholdIsInclusiveAtTheExactFinalMatch(cur realm, t *testing.T) {
	setup(t, cur)
	testing.IssueCoins(cAddr, chain.Coins{{Denom: "ugnot", Amount: int64(2 * g)}})
	beforeTeam, beforeSponsor := balance(teamA), balance(sponsor4)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	challenges.Settle(cross(cur), cEdge)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	challenges.Settle(cross(cur), cEdgeUp)
	uassert.Equal(t, beforeTeam+1*g, balance(teamA))       // match 10 GNOT >= 10 GNOT: paid
	uassert.Equal(t, beforeSponsor+1*g, balance(sponsor4)) // 10 GNOT < 10 GNOT + 1 ugnot: refunded
}

func TestBonusComesBackWhenTheRoundIsCancelled(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetHeight(100)
	testing.SetRealm(testing.NewUserRealm(organizer))
	sendTo(vAddr, 10*g)
	rid := versura.CreateRound(cross(cur), "Cancelled", "", "", 200, 100_000, 5*g, 0, true, false, 10000, false, 0)
	testing.SetOriginSend(nil)
	versura.AddProject(cross(cur), rid, "One", "", teamA)
	testing.SetRealm(testing.NewUserRealm(sponsor3))
	sendTo(cAddr, 2*g)
	id := challenges.CreateChallenge(cross(cur), rid, 1, 1)
	testing.SetOriginSend(nil)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.CancelRound(cross(cur), rid)
	before := balance(sponsor3)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	challenges.Settle(cross(cur), id)
	uassert.Equal(t, before+2*g, balance(sponsor3))
}

func TestAttachedCoinsAreRefused(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(organizer))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1}})
	uassert.AbortsWithMessage(t, cur, "challenges: this call takes no coins", func() { challenges.Settle(cross(cur), 1) })
	testing.SetOriginSend(nil)
}
