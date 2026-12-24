package main

// The rules, as ui/rules.js has them; tests/rules.test.mjs holds the two together.
// A board is 225 bytes, row by row: 0 empty, 1 black, 2 white. Black begins.

const (
	size   = 15
	points = size * size
	black  = 1
	white  = 2
)

type line struct{ x, y int }

var lines = [4]line{{1, 0}, {0, 1}, {1, 1}, {1, -1}}

type board [points]byte

// look answers the color some steps away along a line, or 9 past the edge.
func (on *board) look(point int, along line, steps int) byte {
	x, y := point%size+along.x*steps, point/size+along.y*steps
	if x < 0 || y < 0 || x >= size || y >= size {
		return 9
	}
	return on[y*size+x]
}

func (along line) from(point, steps int) int { return point + along.x*steps + along.y*steps*size }

// row answers how far the unbroken row through a point reaches, back and ahead.
func (on *board) row(point int, along line, color byte) (back, ahead int) {
	for on.look(point, along, -back-1) == color {
		back++
	}
	for on.look(point, along, ahead+1) == color {
		ahead++
	}
	return back, ahead
}

// five says whether a winning row runs through a stone. Black in Renju needs exactly five.
func (on *board) five(point int, renju bool) bool {
	color := on[point]
	for _, along := range lines {
		back, ahead := on.row(point, along, color)
		long := back + ahead + 1
		if long == 5 || long > 5 && !(renju && color == black) {
			return true
		}
	}
	return false
}

// fiveWith says whether black, with a stone on both points, has exactly five through them.
func (on *board) fiveWith(point int, along line, steps int) bool {
	if on.look(point, along, steps) != 0 {
		return false
	}
	put := along.from(point, steps)
	on[put] = black
	back, ahead := on.row(point, along, black)
	on[put] = 0
	return back+ahead+1 == 5 && steps >= -back && steps <= ahead
}

// fours counts the fours black's stone makes on one line: 0, 1 or 2. An open four is one.
func (on *board) fours(point int, along line) int {
	found := 0
	for steps := -4; steps <= 4; steps++ {
		if steps != 0 && on.fiveWith(point, along, steps) {
			found++
		}
	}
	if found < 2 {
		return found
	}
	if back, ahead := on.row(point, along, black); found == 2 && back+ahead+1 == 4 {
		return 1
	}
	return 2
}

// three says whether black's stone makes a three on a line: one more, on a point black may take, is an open four.
func (on *board) three(point int, along line) bool {
	for steps := -3; steps <= 3; steps++ {
		if steps == 0 || on.look(point, along, steps) != 0 {
			continue
		}
		put := along.from(point, steps)
		on[put] = black
		back, ahead := on.row(point, along, black)
		open := back+ahead+1 == 4 && steps >= -back && steps <= ahead &&
			on.fiveWith(point, along, -back-1) && on.fiveWith(point, along, ahead+1)
		on[put] = 0
		if open && on.forbidden(put) == "" {
			return true
		}
	}
	return false
}

// forbidden says why black may not take an empty point in Renju: "long", "fours" or "threes".
func (on *board) forbidden(point int) string {
	if on[point] != 0 {
		return ""
	}
	on[point] = black
	defer func() { on[point] = 0 }()
	long := false
	for _, along := range lines {
		back, ahead := on.row(point, along, black)
		if back+ahead+1 == 5 {
			return ""
		}
		long = long || back+ahead+1 > 5
	}
	if long {
		return "long"
	}
	fours, threes := 0, 0
	for _, along := range lines {
		made := on.fours(point, along)
		fours += made
		if made == 0 && on.three(point, along) {
			threes++
		}
	}
	if fours > 1 {
		return "fours"
	}
	if threes > 1 {
		return "threes"
	}
	return ""
}

// game is a board and how it came to be.
type game struct {
	renju  bool
	board  board
	moves  []int
	winner byte
	full   bool
}

func (now *game) over() bool { return now.winner != 0 || now.full }

// dead tells whether no five can come any more: every five points in a row hold both colors.
func (now *game) dead() bool {
	if now.winner != 0 || len(now.moves) < 60 {
		return false
	}
	for point := 0; point < points; point++ {
		for _, line := range [][2]int{{1, 0}, {0, 1}, {1, 1}, {-1, 1}} {
			x, y := point%size+4*line[0], point/size+4*line[1]
			if x < 0 || x >= size || y >= size {
				continue
			}
			seen := byte(0)
			for i := 0; i < 5; i++ {
				seen |= now.board[point+i*(line[0]+line[1]*size)]
			}
			if seen != 3 {
				return false
			}
		}
	}
	return true
}

func (now *game) turn() byte { return byte(len(now.moves)%2) + 1 }

// play puts the next stone. It answers "", or why it may not be: over, taken, long, fours, threes.
func (now *game) play(point int) string {
	if now.over() {
		return "over"
	}
	if point < 0 || point >= points || now.board[point] != 0 {
		return "taken"
	}
	color := now.turn()
	if now.renju && color == black {
		if why := now.board.forbidden(point); why != "" {
			return why
		}
	}
	now.board[point] = color
	now.moves = append(now.moves, point)
	if now.board.five(point, now.renju) {
		now.winner = color
	}
	now.full = now.winner == 0 && len(now.moves) == points
	return ""
}

func replay(moves []int, renju bool) (*game, string) {
	now := &game{renju: renju}
	for _, point := range moves {
		if why := now.play(point); why != "" {
			return now, why
		}
	}
	return now, ""
}

// written keeps moves as text, two letters each: across, then down.
func written(moves []int) string {
	text := make([]byte, 0, len(moves)*2)
	for _, point := range moves {
		text = append(text, byte('a'+point%size), byte('a'+point/size))
	}
	return string(text)
}

func readMoves(text string) []int {
	moves := []int{}
	for at := 0; at+1 < len(text); at += 2 {
		moves = append(moves, int(text[at+1]-'a')*size+int(text[at]-'a'))
	}
	return moves
}
