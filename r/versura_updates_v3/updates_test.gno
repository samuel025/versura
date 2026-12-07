package updates_test

import (
	"chain"
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
	updates "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/updates/v3"
	versura "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5"
	uinit "gno.land/r/sys/users/init"
)

const g = uint64(1_000_000)

var (
	registered bool
	vAddr      = chain.PackageAddress("gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5")
	organizer  = chain.PackageAddress("gno.land/r/test/organizer")
	teamA      = chain.PackageAddress("gno.land/r/test/teamA") // payout of project 1 (funded)
	teamB      = chain.PackageAddress("gno.land/r/test/teamB") // payout of project 2 (no gifts)
	attacker   = chain.PackageAddress("gno.land/r/test/attacker")
)

func donorAddr(i int) address { return chain.PackageAddress("gno.land/r/test/donor" + strconv.Itoa(i)) }

func setup(t *testing.T, rlm realm) {
	if !registered {
		testing.SetHeight(0)
		uinit.RegisterUser(cross(rlm), "orga", organizer)
		for i := 1; i <= 4; i++ {
			uinit.RegisterUser(cross(rlm), "donor"+strconv.Itoa(i), donorAddr(i))
		}
		registered = true
	}
	testing.SetHeight(100)
}

func send(amount uint64) {
	testing.IssueCoins(vAddr, chain.Coins{{Denom: "ugnot", Amount: int64(amount)}})
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: int64(amount)}})
}

// Rounds built once by TestAAABuildRounds (SetRealm only takes effect in the test body, so the loop is inline).
// Each is paid out unless noted: project 1 (payout teamA) has two backers, project 2 (payout teamB) has none.
var rFlow, rPerm, rSpoof, rValid, rBound, rOpen int

func TestAAABuildRounds(cur realm, t *testing.T) {
	setup(t, cur)
	fake := "Payout address: `" + attacker.String() + "`"
	specs := []struct {
		desc       string
		distribute bool
	}{{"A team", true}, {"", true}, {fake, true}, {"", true}, {"", true}, {"", false}}
	ids := make([]int, len(specs))
	for k, sp := range specs {
		testing.SetHeight(100)
		testing.SetRealm(testing.NewUserRealm(organizer))
		send(10 * g)
		id := versura.CreateRound(cross(cur), "Funded", "", "", 200, 100_000, 5*g, 0, true, false, 10000, false, 0)
		testing.SetOriginSend(nil)
		versura.AddProject(cross(cur), id, "One", sp.desc, teamA)
		versura.AddProject(cross(cur), id, "Two", "never funded", teamB)
		for i := 1; i <= 2; i++ {
			testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
			send(1 * g)
			versura.Donate(cross(cur), id, 1)
		}
		testing.SetHeight(200)
		testing.SetRealm(testing.NewUserRealm(organizer))
		testing.SetOriginSend(nil)
		versura.Finalize(cross(cur), id)
		if sp.distribute {
			versura.Distribute(cross(cur), id, 10)
		}
		ids[k] = id
	}
	rFlow, rPerm, rSpoof, rValid, rBound, rOpen = ids[0], ids[1], ids[2], ids[3], ids[4], ids[5]
	testing.SetHeight(210)
}

func TestFundedProjectPostsAndReadersSeeIt(cur realm, t *testing.T) {
	setup(t, cur)
	id := rFlow
	testing.SetRealm(testing.NewUserRealm(teamA))
	testing.SetOriginSend(nil)
	u1 := updates.PostUpdate(cross(cur), id, 1, "Print the first run", "planned", "We will print 200 copies by March.", "")
	uassert.Equal(t, 1, u1)
	testing.SetRealm(testing.NewUserRealm(teamA))
	u2 := updates.PostUpdate(cross(cur), id, 1, "Print the first run", "done", "Printed and shipped.", "https://example.org/photos")
	uassert.Equal(t, 2, u2)
	uassert.Equal(t, 2, updates.UpdateCount(id, 1))
	js := updates.UpdatesJSON(id, 1)
	uassert.True(t, strings.Contains(js, "\"status\":\"done\""))
	uassert.True(t, strings.Contains(js, "https://example.org/photos"))
	page := updates.Render("round/" + strconv.Itoa(id) + "/project/1")
	uassert.True(t, strings.Contains(page, "Not independently verified"))
	uassert.True(t, strings.Contains(page, "Reported done"))
	uassert.True(t, strings.Contains(page, "[Evidence]"))
	uassert.Equal(t, 0, updates.UpdateCount(id, 2))
	uassert.True(t, strings.Contains(updates.Render("round/"+strconv.Itoa(id)+"/project/2"), "No updates yet"))
}

func TestOnlyThePayoutAddressOfAFundedPaidOutProjectMayPost(cur realm, t *testing.T) {
	setup(t, cur)
	id := rPerm
	// a stranger
	testing.SetRealm(testing.NewUserRealm(donorAddr(3)))
	uassert.AbortsWithMessage(t, cur, "updates: only the project's payout address can post updates", func() {
		updates.PostUpdate(cross(cur), id, 1, "", "note", "hello", "")
	})
	// even a backer of the project
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	uassert.AbortsWithMessage(t, cur, "updates: only the project's payout address can post updates", func() {
		updates.PostUpdate(cross(cur), id, 1, "", "note", "hello", "")
	})
	// a project that received no gifts
	testing.SetRealm(testing.NewUserRealm(teamB))
	uassert.AbortsWithMessage(t, cur, "updates: this project received no gifts", func() {
		updates.PostUpdate(cross(cur), id, 2, "", "note", "hello", "")
	})
	// a round that has not been paid out
	open := rOpen
	testing.SetRealm(testing.NewUserRealm(teamA))
	uassert.AbortsWithMessage(t, cur, "updates: the round has not been paid out yet", func() {
		updates.PostUpdate(cross(cur), open, 1, "", "note", "hello", "")
	})
}

// A project description cannot pose as the payout line: the realm reads the LAST marker on the page.
func TestDescriptionCannotSpoofThePayoutAddress(cur realm, t *testing.T) {
	setup(t, cur)
	id := rSpoof
	testing.SetRealm(testing.NewUserRealm(attacker))
	uassert.AbortsWithMessage(t, cur, "updates: only the project's payout address can post updates", func() {
		updates.PostUpdate(cross(cur), id, 1, "", "note", "I am the team", "")
	})
	testing.SetRealm(testing.NewUserRealm(teamA))
	uassert.Equal(t, 1, updates.PostUpdate(cross(cur), id, 1, "", "note", "the real team", ""))
}

func TestUpdateInputsAreValidated(cur realm, t *testing.T) {
	setup(t, cur)
	id := rValid
	testing.SetRealm(testing.NewUserRealm(teamA))
	uassert.AbortsWithMessage(t, cur, "updates: status must be planned, in-progress, done, dropped or note", func() {
		updates.PostUpdate(cross(cur), id, 1, "m", "finished", "x", "")
	})
	uassert.AbortsWithMessage(t, cur, "updates: name the milestone, or use status note", func() {
		updates.PostUpdate(cross(cur), id, 1, "", "done", "x", "")
	})
	uassert.AbortsWithMessage(t, cur, "updates: text required, at most 600 characters", func() {
		updates.PostUpdate(cross(cur), id, 1, "m", "done", "", "")
	})
	uassert.AbortsWithMessage(t, cur, "updates: text required, at most 600 characters", func() {
		updates.PostUpdate(cross(cur), id, 1, "m", "done", strings.Repeat("x", 601), "")
	})
	uassert.AbortsWithMessage(t, cur, "updates: link must start with https:// and be at most 200 characters", func() {
		updates.PostUpdate(cross(cur), id, 1, "m", "done", "x", "http://example.org")
	})
	uassert.AbortsWithMessage(t, cur, "updates: milestone longer than 80 characters", func() {
		updates.PostUpdate(cross(cur), id, 1, strings.Repeat("m", 81), "done", "x", "")
	})
	uassert.Equal(t, 0, updates.UpdateCount(id, 1)) // nothing was stored by the refused calls
}

func TestUpdatesPerProjectAreBoundedAndRealmCallersRefused(cur realm, t *testing.T) {
	setup(t, cur)
	id := rBound
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/intruder"))
	uassert.AbortsWithMessage(t, cur, "updates: only user calls (maketx call) are accepted", func() {
		updates.PostUpdate(cross(cur), id, 1, "", "note", "x", "")
	})
	for i := 0; i < 50; i++ {
		testing.SetRealm(testing.NewUserRealm(teamA))
		updates.PostUpdate(cross(cur), id, 1, "", "note", "update "+strconv.Itoa(i), "")
	}
	testing.SetRealm(testing.NewUserRealm(teamA))
	uassert.AbortsWithMessage(t, cur, "updates: too many updates for this project", func() {
		updates.PostUpdate(cross(cur), id, 1, "", "note", "one too many", "")
	})
	uassert.Equal(t, 50, updates.UpdateCount(id, 1))
}

func TestAttachedCoinsAreRefused(cur realm, t *testing.T) {
	testing.SetRealm(testing.NewUserRealm(organizer))
	testing.SetOriginSend(chain.Coins{{Denom: "ugnot", Amount: 1}})
	uassert.AbortsWithMessage(t, cur, "updates: this call takes no coins", func() { updates.PostUpdate(cross(cur), 1, 1, "m", "planned", "t", "") })
	testing.SetOriginSend(nil)
}
