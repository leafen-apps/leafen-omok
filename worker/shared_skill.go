package main

// Shared by games, with nothing of this one in it: points for skill, which
// rise with a win and fall with a loss, more against a stronger player.

import "math"

const (
	skillAtFirst = 1000
	skillLeast   = 100
	skillStep    = 32
	scoredAWeek  = 6 // games of the same two people that count for skill in a week
	winsAWeek    = 3 // and that count in the week's ranking for each of them
)

// skillAfter answers both players' points after a game. `result` is the
// first's: 1 won, 0.5 drawn, 0 lost; `edge` the points moving first is worth.
func skillAfter(first, second, edge int, result float64) (int, int) {
	expected := 1 / (1 + math.Pow(10, float64(second-first-edge)/400))
	change := int(math.Round(skillStep * (result - expected)))
	return max(skillLeast, first+change), max(skillLeast, second-change)
}
