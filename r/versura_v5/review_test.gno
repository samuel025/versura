package versura_test

import (
	"strconv"
	"strings"
	"testing"

	"gno.land/p/nt/uassert/v0"
	versura "gno.land/r/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/v5"
)

// Donors 1 and 2 back project 1, donors 3 and 4 back project 2. Donor 5 is the co-curator.
// The round ends at 200 and can be reviewed until 250.
func reviewRound(_ int, rlm realm) int {
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := newRound(10*g, 0, rlm)
	versura.AddCurator(cross(rlm), id, donorAddr(5))
	versura.SetReviewWindow(cross(rlm), id, 50)
	return id
}

func TestTwoCuratorsCanCutAndTheMatchIsRecalculated(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := reviewRound(0, cur)
	for i := 1; i <= 4; i++ {
		testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
		donate(donorAddr(i), id, (i+1)/2, 1*g, cur)
	}
	send(0)
	testing.SetHeight(200)
	for i := 3; i <= 4; i++ {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.ReduceWeight(cross(cur), id, donorAddr(i), 0, "funded by one wallet")
		uassert.Equal(t, uint64(10000), versura.DonorWeight(id, donorAddr(i))) // one vote is not enough
		testing.SetRealm(testing.NewUserRealm(donorAddr(5)))
		versura.ReduceWeight(cross(cur), id, donorAddr(i), 0, "funded by one wallet")
		uassert.Equal(t, uint64(0), versura.DonorWeight(id, donorAddr(i)))
	}
	_, donations, score, estimate := versura.ProjectInfo(id, 2)
	uassert.Equal(t, 2*g, donations) // the gifts are untouched
	uassert.Equal(t, uint64(0), score)
	uassert.Equal(t, uint64(0), estimate)

	testing.SetRealm(testing.NewUserRealm(donorAddr(3)))
	versura.ReplyToCut(cross(cur), id, "we are two flatmates")
	js := versura.Render("round/" + strconv.Itoa(id) + "/json")
	uassert.True(t, strings.Contains(js, "\"reply\":\"we are two flatmates\""))
	uassert.True(t, strings.Contains(js, "\"from\":10000,\"to\":0"))

	testing.SetHeight(250)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.Finalize(cross(cur), id)
	uassert.Equal(t, 10*g, match(t, id, 1))
	uassert.Equal(t, uint64(0), match(t, id, 2))
}

func TestReviewGuards(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := reviewRound(0, cur)
	for i := 1; i <= 4; i++ {
		testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
		donate(donorAddr(i), id, (i+1)/2, 1*g, cur)
	}
	send(0)
	const window = "versura: weights can only be reduced during the review window"
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, window, func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(1), 0, "x")
	})
	send(0)
	testing.SetHeight(200)
	testing.SetRealm(testing.NewUserRealm(donorAddr(6)))
	uassert.AbortsWithMessage(t, cur, "versura: only the organizer or a curator can reduce a weight", func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(1), 0, "x")
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: a weight can only be reduced", func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(1), 10000, "x")
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: this wallet did not give to the round", func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(7), 0, "x")
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: give a reason of at most 200 characters", func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(1), 0, "")
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	versura.ReduceWeight(cross(cur), id, donorAddr(1), 0, "x")
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: you already voted for this cut", func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(1), 0, "x")
	})
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: the review window is still open", func() {
		versura.Finalize(cross(cur), id)
	})
	send(0)
	testing.SetHeight(250)
	testing.SetRealm(testing.NewUserRealm(donorAddr(5)))
	uassert.AbortsWithMessage(t, cur, window, func() {
		versura.ReduceWeight(cross(cur), id, donorAddr(1), 0, "x")
	})
	send(0)
}

func TestReviewWindowIsFixedAtTheFirstGift(cur realm, t *testing.T) {
	setup(t, cur)
	testing.SetRealm(testing.NewUserRealm(organizer))
	id := reviewRound(0, cur)
	for i := 1; i <= 4; i++ {
		testing.SetRealm(testing.NewUserRealm(donorAddr(i)))
		donate(donorAddr(i), id, (i+1)/2, 1*g, cur)
	}
	send(0)
	testing.SetRealm(testing.NewUserRealm(organizer))
	uassert.AbortsWithMessage(t, cur, "versura: the review window is fixed once the first gift is made", func() {
		testing.SetRealm(testing.NewUserRealm(organizer))
		versura.SetReviewWindow(cross(cur), id, 0)
	})
	send(0)
}
