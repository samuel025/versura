package versura_test

import (
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
	versura "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5"
)

// With two approvals required, the organizer alone must not be able to hand out full weight.
func TestOrganizerAloneCannotCreateAParticipant(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 2, cur)
	versura.AddProject(cross(cur), id, "Sock", "", donorAddr(25))
	uassert.False(t, versura.IsParticipant(id, donorAddr(25)))
	uassert.Equal(t, uint64(0), versura.DonorWeight(id, donorAddr(25)))
}

func TestOneCuratorAloneCannotListAWallet(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 2, cur)
	versura.ListWallets(cross(cur), id, donorAddr(26).String())
	uassert.Equal(t, uint64(0), versura.DonorWeight(id, donorAddr(26)))
}

// A sponsor's unused money must not go to the organizer.
func TestUnusedSponsorMoneyStaysTheSponsors(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newRound(10*g, 0, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(27)))
	send(30 * g)
	versura.TopUpPool(cross(cur), id)
	send(0)
	finalize(id, cur)
	versura.Distribute(cross(cur), id, 0)
	before := balance(organizer)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.RefundRemainder(cross(cur), id)
	uassert.Equal(t, 10*g, balance(organizer)-before)
}

func TestTwoCuratorsCanListAWalletAndTheListClosesAtTheFirstGift(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 2, cur)
	versura.AddCurator(cross(cur), id, donorAddr(24))
	pid := versura.AddProject(cross(cur), id, "Base", "", payC)
	versura.ApproveProject(cross(cur), id, pid)
	uassert.Equal(t, 0, versura.ListWallets(cross(cur), id, donorAddr(26).String()))
	uassert.Equal(t, 0, versura.ListWallets(cross(cur), id, donorAddr(26).String())) // same curator twice is one vote
	testing.SetRealm(testing.NewUserRealm(donorAddr(24)))
	versura.ApproveProject(cross(cur), id, pid)
	uassert.Equal(t, 1, versura.ListWallets(cross(cur), id, donorAddr(26).String()))
	uassert.Equal(t, uint64(10000), versura.DonorWeight(id, donorAddr(26)))
	testing.SetRealm(testing.NewUserRealm(donorAddr(26)))
	donate(donorAddr(26), id, pid, 1*g, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: the allowlist is fixed once the first gift is made", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.ListWallets(cross(cur), id, donorAddr(27).String())
	})
}

func TestSponsorGetsTheirShareBackOnce(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newRound(10*g, 0, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(27)))
	send(30 * g)
	versura.TopUpPool(cross(cur), id)
	send(0)
	finalize(id, cur)
	versura.Distribute(cross(cur), id, 0)
	before := balance(donorAddr(27))
	testing.SetRealm(testing.NewUserRealm(donorAddr(27)))
	versura.RefundRemainder(cross(cur), id)
	uassert.Equal(t, 30*g, balance(donorAddr(27))-before)
	testing.SetRealm(testing.NewUserRealm(donorAddr(27)))
	uassert.AbortsWithMessage(t, cur, "versura: refund already paid", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(27)))
		versura.RefundRemainder(cross(cur), id)
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
	uassert.AbortsWithMessage(t, cur, "versura: you did not put money into this pool", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
		versura.RefundRemainder(cross(cur), id)
	})
	send(0)
}

func TestBondAndRejection(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 1, cur)
	versura.SetSubmissionBond(cross(cur), id, 2*g)
	testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
	uassert.AbortsWithMessage(t, cur, "versura: send exactly the submission bond of 2000000 ugnot", func() {
		send(0)
		testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
		versura.SubmitProject(cross(cur), id, "Spam", "", payA)
	})
	send(0)
	send(2 * g)
	testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
	pid := versura.SubmitProject(cross(cur), id, "Spam", "", payA)
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.RejectProject(cross(cur), id, pid)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: this project was rejected", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.ApproveProject(cross(cur), id, pid)
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
	uassert.AbortsWithMessage(t, cur, "versura: the round is not over", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
		versura.ClaimBond(cross(cur), id, pid)
	})
	send(0)
	finalize(id, cur)
	before := balance(donorAddr(28))
	testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
	versura.ClaimBond(cross(cur), id, pid)
	uassert.Equal(t, 2*g, balance(donorAddr(28))-before)
	testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
	uassert.AbortsWithMessage(t, cur, "versura: no bond to claim", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(28)))
		versura.ClaimBond(cross(cur), id, pid)
	})
	send(0)
}

func TestAProjectWithGiftsCannotBeRejected(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newRound(10*g, 0, cur)
	testing.SetRealm(testing.NewUserRealm(donorAddr(29)))
	donate(donorAddr(29), id, 1, 1*g, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: a project that has received gifts cannot be rejected", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.RejectProject(cross(cur), id, 1)
	})
}

func TestCancelledRoundReturnsEveryonesMoneyOnce(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newPartRound(10*g, 2, cur)
	versura.AddCurator(cross(cur), id, donorAddr(24))
	pid := versura.AddProject(cross(cur), id, "Base", "", payC)
	versura.ApproveProject(cross(cur), id, pid)
	testing.SetRealm(testing.NewUserRealm(donorAddr(24)))
	versura.ApproveProject(cross(cur), id, pid)
	testing.SetRealm(testing.NewUserRealm(donorAddr(30)))
	donate(donorAddr(30), id, pid, 3*g, cur)
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.CancelRound(cross(cur), id)
	versura.CancelRound(cross(cur), id) // one curator is one vote
	status, _, _, _, _, _ := versura.RoundInfo(id)
	uassert.Equal(t, "Open", status)
	testing.SetRealm(testing.NewUserRealm(donorAddr(24)))
	versura.CancelRound(cross(cur), id)
	status, _, _, _, _, _ = versura.RoundInfo(id)
	uassert.Equal(t, "Cancelled", status)

	d, o := balance(donorAddr(30)), balance(organizer)
	uassert.Equal(t, 3*g, versura.GiftDue(id, pid, donorAddr(30)))
	uassert.Equal(t, 10*g, versura.RefundDue(id, organizer))
	uassert.Equal(t, uint64(0), versura.RefundDue(id, donorAddr(30)))
	testing.SetRealm(testing.NewUserRealm(donorAddr(30)))
	versura.ClaimDonation(cross(cur), id, pid)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.RefundRemainder(cross(cur), id)
	uassert.Equal(t, 3*g, balance(donorAddr(30))-d)
	uassert.Equal(t, 10*g, balance(organizer)-o)
	uassert.Equal(t, uint64(0), versura.GiftDue(id, pid, donorAddr(30)))
	uassert.Equal(t, uint64(0), versura.RefundDue(id, organizer))
	testing.SetRealm(testing.NewUserRealm(donorAddr(30)))
	uassert.AbortsWithMessage(t, cur, "versura: nothing to claim", func() {
		testing.SetRealm(testing.NewUserRealm(donorAddr(30)))
		versura.ClaimDonation(cross(cur), id, pid)
	})
	uassert.AbortsWithMessage(t, cur, "versura: round already finalized", func() {
		testing.SetHeight(200)
		versura.Finalize(cross(cur), id)
	})
}

func TestReadFunctions(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newRound(10*g, 0, cur)
	for i := 1; i <= 3; i++ {
		testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
		donate(donorAddr(i), id, 1, 1*g, cur)
	}
	uassert.Equal(t, payA, versura.PayoutOf(id, 1))
	count := func(s string) int { return len(strings.Split(strings.TrimSpace(s), "\n")) }
	uassert.Equal(t, 2, count(versura.DonorPage(id, 1, 0, 2)))
	uassert.Equal(t, 1, count(versura.DonorPage(id, 1, 2, 2)))
}

func TestARoundCannotBeCancelledAfterItEnds(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newRound(10*g, 0, cur)
	testing.SetHeight(200)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: only a running round can be cancelled", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.CancelRound(cross(cur), id)
	})
}
