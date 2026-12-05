// Package starter is the smallest useful consumer of the Versura quadratic-funding engine.
// Copy this folder, change the module path in gnomod.toml to your own namespace, and build your
// rounds on top of Plan. r/grants shows a complete realm (funds, rounds, payouts) built the same way.
//
// Plan is a plain function, not a crossing one: it holds no state and moves no coins, so any realm
// or test can call it. Keep vectors_test.gno passing and your realm agrees with Versura's reference.
package starter

import (
	"strconv"

	"gno.land/p/g1utua9fqte9cdlvc4rpe3xfe2cjm9h52azytm96/versura/qf"
)

// Plan splits pool across projects. totals[i] holds one entry per backer of project i: that backer's
// TOTAL for the project in ugnot (add repeat gifts together before calling). maxBps caps one project's
// match as basis points of the pool (0 = no cap). It returns each project's match and the refund.
func Plan(pool, maxBps uint64, totals [][]uint64) (matches []uint64, refund uint64) {
	excesses := make([]uint64, len(totals))
	for i, backers := range totals {
		var score, donated uint64
		for _, total := range backers {
			score += qf.ScoreDelta(0, total) // 1. each backer's term: floor(1e6 * sqrt(total))
			donated += total                 // 2. D: money actually given
		}
		excesses[i] = qf.Excess(score, donated) // 3. weight: max(0, S^2/1e12 - D)
	}
	return qf.Allocate(pool, excesses, maxBps) // 4. split the pool, rounding down
}

// Render shows one worked example so the realm page is not empty.
func Render(path string) string {
	m, r := Plan(50_000_000, 0, [][]uint64{{1_000_000, 1_000_000, 1_000_000, 1_000_000, 1_000_000}, {5_000_000}})
	return "# qf-starter\n\nFive backers giving 1 GNOT each versus one backer giving 5 GNOT, 50 GNOT pool:\n\n" +
		"| Project | Match (ugnot) |\n|---|---|\n| A (5 backers) | " + strconv.FormatUint(m[0], 10) +
		" |\n| B (1 backer) | " + strconv.FormatUint(m[1], 10) + " |\n\nRefund: " + strconv.FormatUint(r, 10) + " ugnot\n"
}
