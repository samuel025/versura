package versura_test

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
	versura "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5"
)

// newPartRound: participants-only, open submissions, unlisted weight 0, `need` approvals.
func newPartRound(pool, need uint64, rlm realm) int {
	send(pool)
	id := versura.CreateRound(cross(rlm), "Participants", "", "", 200, 100_000, 5*g, 0, true, true, 0, true, need)
	send(0)
	return id
}

func TestParticipantsRoundSettingsAreValidated(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	send(10 * g)
	uassert.AbortsWithMessage(t, cur, "versura: approvalsNeeded must be between 1 and 6", func() {
		send(10 * g)
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.CreateRound(cross(cur), "X", "", "", 300, 1, 2, 0, false, true, 0, true, 0)
	})
	send(0)
	send(10 * g)
	uassert.AbortsWithMessage(t, cur, "versura: approvalsNeeded must be between 1 and 6", func() {
		send(10 * g)
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.CreateRound(cross(cur), "X", "", "", 300, 1, 2, 0, false, true, 0, true, 7)
	})
	send(0)
	send(10 * g)
	uassert.AbortsWithMessage(t, cur, "versura: approvalsNeeded applies only to participants-only rounds", func() {
		send(10 * g)
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.CreateRound(cross(cur), "X", "", "", 300, 1, 2, 0, false, true, 0, false, 2)
	})
	send(0)
}

func TestSubmittedProjectIsPendingUntilApproved(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	pid := versura.SubmitProject(cross(cur), id, "Lamp", "d", payA)
	send(0)
	// nobody can give to a pending project
	testing.SetRealm(testing.NewUserRealm(donorAddr(2)))
	send(1 * g)
	uassert.AbortsWithMessage(t, cur, "versura: this project is not approved yet", func() {
		send(1 * g)
		testing.SetRealm(testing.NewUserRealm(donorAddr(2)))
		versura.Donate(cross(cur), id, pid)
	})
	send(0)
	// the submitter is not a participant yet, and cannot give anywhere meanwhile
	uassert.False(t, versura.IsParticipant(id, donorAddr(1)))
	testing.SetRealm(testing.NewUserRealm(organizer))
	other := versura.AddProject(cross(cur), id, "Org project", "", payC)
	versura.ApproveProject(cross(cur), id, other)
	testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
	send(1 * g)
	uassert.AbortsWithMessage(t, cur, "versura: your own project is not approved yet; gifts from you count only after it is", func() {
		send(1 * g)
		testing.SetRealm(testing.NewUserRealm(donorAddr(1)))
		versura.Donate(cross(cur), id, other)
	})
	send(0)
	// approval by the organizer (1 needed) opens it up and makes the submitter a participant
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.ApproveProject(cross(cur), id, pid)
	uassert.True(t, versura.IsParticipant(id, donorAddr(1)))
	uassert.Equal(t, uint64(10000), versura.DonorWeight(id, donorAddr(1)))
	uassert.Equal(t, uint64(0), versura.DonorWeight(id, donorAddr(2))) // unlisted stranger
	testing.SetRealm(testing.NewUserRealm(donorAddr(2)))
	donate(donorAddr(2), id, pid, 1*g, cur)
	uassert.Equal(t, uint64(0), versura.DonorWeight(id, donorAddr(2))) // frozen at 0
	// an organizer-added project needs approval too; once approved its payout is a participant
	uassert.True(t, versura.IsParticipant(id, payC))
}

func TestParticipantCannotFundOwnProject(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(3)))
	mine := versura.SubmitProject(cross(cur), id, "Mine", "", payA)
	send(0)
	testing.SetRealm(testing.NewUserRealm(donorAddr(4)))
	theirs := versura.SubmitProject(cross(cur), id, "Theirs", "", payC)
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.ApproveProject(cross(cur), id, mine)
	versura.ApproveProject(cross(cur), id, theirs)
	testing.SetRealm(testing.NewUserRealm(donorAddr(3)))
	send(1 * g)
	uassert.AbortsWithMessage(t, cur, "versura: a project's payout address or submitter cannot donate to it", func() {
		send(1 * g)
		testing.SetRealm(testing.NewUserRealm(donorAddr(3)))
		versura.Donate(cross(cur), id, mine)
	})
	send(0)
	// but they can back another participant's project, at full power
	donate(donorAddr(3), id, theirs, 1*g, cur)
	uassert.Equal(t, uint64(10000), versura.DonorWeight(id, donorAddr(3)))
}

func TestGivingBeforeSubmittingIsRefused(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	base := versura.AddProject(cross(cur), id, "Base", "", payC)
	versura.ApproveProject(cross(cur), id, base)
	testing.SetRealm(testing.NewUserRealm(donorAddr(5)))
	donate(donorAddr(5), id, base, 1*g, cur) // frozen at the unlisted weight
	uassert.AbortsWithMessage(t, cur, "versura: you gave to this round before submitting, so your matching weight is already fixed; submit before giving", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(5)))
		versura.SubmitProject(cross(cur), id, "Late", "", payA)
	})
}

func TestApprovalThresholdAndCurators(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 2, cur)
	// curator management
	testing.SetRealm(testing.NewUserRealm(donorAddr(6)))
	uassert.AbortsWithMessage(t, cur, "versura: only the organizer can add curators", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(6)))
		versura.AddCurator(cross(cur), id, donorAddr(7))
	})
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: invalid curator address", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.AddCurator(cross(cur), id, address("nope"))
	})
	uassert.AbortsWithMessage(t, cur, "versura: already a curator", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.AddCurator(cross(cur), id, organizer)
	})
	versura.AddCurator(cross(cur), id, donorAddr(7))
	uassert.AbortsWithMessage(t, cur, "versura: already a curator", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.AddCurator(cross(cur), id, donorAddr(7))
	})
	uassert.True(t, versura.IsCurator(id, donorAddr(7)))
	uassert.False(t, versura.IsCurator(id, donorAddr(8)))

	testing.SetRealm(testing.NewUserRealm(donorAddr(9)))
	pid := versura.SubmitProject(cross(cur), id, "Lamp", "", payA)
	send(0)
	// a stranger cannot approve
	testing.SetRealm(testing.NewUserRealm(donorAddr(8)))
	uassert.AbortsWithMessage(t, cur, "versura: only the organizer or a curator can approve projects", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(8)))
		versura.ApproveProject(cross(cur), id, pid)
	})
	// first approval is recorded but is not enough
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.ApproveProject(cross(cur), id, pid)
	uassert.False(t, versura.IsParticipant(id, donorAddr(9)))
	uassert.True(t, strings.Contains(versura.Render("round/"+strconv.Itoa(id)), "pending 1/2 approvals"))
	uassert.AbortsWithMessage(t, cur, "versura: you already approved this project", func() { testing.SetRealm(testing.NewUserRealm(organizer)); versura.ApproveProject(cross(cur), id, pid) })
	// the second distinct curator completes it
	testing.SetRealm(testing.NewUserRealm(donorAddr(7)))
	versura.ApproveProject(cross(cur), id, pid)
	uassert.True(t, versura.IsParticipant(id, donorAddr(9)))
	uassert.AbortsWithMessage(t, cur, "versura: project is already approved", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(7)))
		versura.ApproveProject(cross(cur), id, pid)
	})
	js := versura.Render("round/" + strconv.Itoa(id) + "/json")
	uassert.True(t, strings.Contains(js, "\"participantsOnly\":true"))
	uassert.True(t, strings.Contains(js, "\"approvalsNeeded\":2"))
	uassert.True(t, strings.Contains(js, "\"approved\":true"))
	uassert.True(t, strings.Contains(js, "\"curators\":1"))
}

func TestCuratorsCannotApproveTheirOwnProject(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	versura.AddCurator(cross(cur), id, donorAddr(10))
	testing.SetRealm(testing.NewUserRealm(donorAddr(10)))
	mine := versura.SubmitProject(cross(cur), id, "Mine", "", payA)
	send(0)
	uassert.AbortsWithMessage(t, cur, "versura: you cannot approve your own project", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(10)))
		versura.ApproveProject(cross(cur), id, mine)
	})
	// the organizer's approval is fine
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.ApproveProject(cross(cur), id, mine)
	uassert.True(t, versura.IsParticipant(id, donorAddr(10)))
}

func TestCuratorsAreFrozenAfterTheFirstGiftAndCapped(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	base := versura.AddProject(cross(cur), id, "Base", "", payC)
	versura.ApproveProject(cross(cur), id, base)
	for i := 11; i <= 15; i++ {
		versura.AddCurator(cross(cur), id, donorAddr(i))
	}
	uassert.AbortsWithMessage(t, cur, "versura: too many curators", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.AddCurator(cross(cur), id, donorAddr(16))
	})
	id2 := newPartRound(10*g, 1, cur)
	b2 := versura.AddProject(cross(cur), id2, "Base", "", payC)
	versura.ApproveProject(cross(cur), id2, b2)
	testing.SetRealm(testing.NewUserRealm(donorAddr(17)))
	donate(donorAddr(17), id2, b2, 1*g, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: curators are fixed once the first gift is made", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.AddCurator(cross(cur), id2, donorAddr(18))
	})
	_ = base
}

func TestCuratorsCanListWallets(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	versura.AddCurator(cross(cur), id, donorAddr(19))
	testing.SetRealm(testing.NewUserRealm(donorAddr(19)))
	uassert.Equal(t, 1, versura.ListWallets(cross(cur), id, donorAddr(20).String()))
	uassert.Equal(t, uint64(10000), versura.DonorWeight(id, donorAddr(20)))
}

// Participants back each other and an organizer-added project; unlisted wallets backing a project earn no match.
func TestParticipantsOnlyPayoutEndToEnd(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	base := versura.AddProject(cross(cur), id, "Base", "", payC)
	versura.ApproveProject(cross(cur), id, base)
	testing.SetRealm(testing.NewUserRealm(donorAddr(21)))
	p1 := versura.SubmitProject(cross(cur), id, "One", "", payA)
	send(0)
	testing.SetRealm(testing.NewUserRealm(donorAddr(22)))
	p2 := versura.SubmitProject(cross(cur), id, "Two", "", payA)
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.ApproveProject(cross(cur), id, p1)
	versura.ApproveProject(cross(cur), id, p2)
	// two participants back Base: they count fully
	testing.SetRealm(testing.NewUserRealm(donorAddr(21)))
	donate(donorAddr(21), id, base, 1*g, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(22)))
	donate(donorAddr(22), id, base, 1*g, cur)
	// three unlisted wallets back project One: no matching power
	for i := 23; i <= 25; i++ {
		testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
		donate(donorAddr(i), id, p1, 1*g, cur)
	}
	uassert.True(t, match(t, id, base) > 0)
	uassert.Equal(t, uint64(0), match(t, id, p1))
	finalize(id, cur)
	uassert.Equal(t, uint64(0), match(t, id, p1))
	uassert.Equal(t, uint64(10*g)-versura_refund(id), match(t, id, base))
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.Distribute(cross(cur), id, 10)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.RefundRemainder(cross(cur), id)
}

func versura_refund(id int) uint64 {
	_, _, _, refund, _, _ := versura.RoundInfo(id)
	return refund
}

// Another realm calling in is refused, so it cannot trigger gifts or rounds that no user funded.
func TestRealmCallersAreRefused(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	base := versura.AddProject(cross(cur), id, "Base", "", payC)
	versura.ApproveProject(cross(cur), id, base)
	send(1 * g)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/intruder"))
	uassert.AbortsWithMessage(t, cur, "versura: only user calls (maketx call) are accepted", func() { versura.Donate(cross(cur), id, base) })
	send(0)
	send(10 * g)
	testing.SetRealm(testing.NewCodeRealm("gno.land/r/test/intruder"))
	uassert.AbortsWithMessage(t, cur, "versura: only user calls (maketx call) are accepted", func() {
		versura.CreateRound(cross(cur), "X", "", "", 300, 1, 2, 0, false, true, 0, false, 0)
	})
	send(0)
}
