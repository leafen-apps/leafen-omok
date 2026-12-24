//go:build wasip1

package main

// A game of two people at a table: what each may do, and the referee's word on it.

import (
	"encoding/json"
	"errors"
	"math/rand/v2"
	"time"
)

const (
	lateBy     = 1500       // milliseconds a move may be on its way past its time
	voidAfter  = 3600       // seconds a guest is gone, and a game well begun may be let go of
	lateWithin = 40_000     // and how long someone has to say that the time is up
	idleEnds   = 14 * 86400 // and the server ends it so
	idleWins   = 3 * 86400  // seconds without a move, and the other may end the game as won
	fewMoves   = 5          // a game given up before this many moves isn't counted
	pairStep   = -2         // in the games kept: two at one screen, where -1 is two at a table
)

// match is what is played at a table.
type match struct {
	Renju    bool   `json:"renju"`
	Clock    int    `json:"clock"` // seconds for a move, 0 for none
	Swap     bool   `json:"swap"`  // one sets the first three stones, the other then chooses a color
	Opening  bool   `json:"opening"`
	Opener   int    `json:"opener"` // the seat that sets them
	Black    int    `json:"black"`  // the seat that has black
	Moves    string `json:"moves"`
	Deadline int64  `json:"deadline"` // of this move, in milliseconds
	Winner   int    `json:"winner"`   // a seat, or -1
	How      string `json:"how"`      // five, resigned, time, idle, draw, full, void
	Helped   bool   `json:"helped"`   // the computer played for someone
	// A clock runs only once both said they are ready, and waits again once
	// a move's time went by with no one there to say so.
	Ready [2]bool `json:"ready"`
	Tried [2]bool `json:"tried"`          // who asked for something already in this turn
	Gain  *[2]int `json:"gain,omitempty"` // what the round that ended gave each seat in skill, where it counted
}

const openingMoves = 3

// turnSeat is the seat to do something: to move, or as a game opens to set a stone or choose.
func (now *table) turnSeat() int {
	if now.Opening && len(now.Moves)/2 < openingMoves {
		return now.Opener
	} else if now.Opening {
		return 1 - now.Opener
	}
	return (now.Black + len(now.Moves)/2) % 2
}

func (now *table) startClock() {
	now.Moved = time.Now().Unix()
	now.Deadline = 0
	if now.Clock > 0 {
		now.Deadline = time.Now().UnixMilli() + int64(now.Clock)*1000
	}
}

// begin starts a round: colors by turns for the same two, by chance at first.
func (now *table) begin(black int) {
	now.State, now.Round, now.Black = "playing", now.Round+1, black
	now.Moves, now.Winner, now.How, now.Ask, now.Again = "", -1, "", ask1{}, [2]bool{}
	now.Stand, now.Helped, now.Asked, now.Listed, now.Declined = [2]bool{}, false, "", false, false
	now.Ready, now.Tried, now.Gain = [2]bool{}, [2]bool{}, nil
	now.Opening, now.Opener = now.Swap, black
	now.startClock()
	if now.Clock > 0 {
		now.hold()
	}
}

// next is who has black, or sets the first stones, in another game of the same two.
func (now *table) next() int {
	if now.Swap {
		return 1 - now.Opener
	}
	return 1 - now.Black
}

// hold stops the clock until both are ready.
func (now *table) hold() {
	now.State, now.Ready, now.Deadline = "held", [2]bool{}, 0
}

func (now *table) firstBlack() int {
	one, two := personOf(now.Seats[0]), personOf(now.Seats[1])
	if one != "" && two != "" {
		low, high := min(one, two), max(one, two)
		if found, err := rows(`SELECT black FROM pairs WHERE one = ? AND two = ?`, low, high); err == nil && len(found) == 1 {
			was := ""
			_ = json.Unmarshal(found[0][0], &was)
			if was == one {
				return 1
			}
			return 0
		}
	}
	return rand.IntN(2)
}

// end closes a round, and answers what is to be kept of it with the table.
func (now *table) end(winner int, how string) ([]sqlStep, error) {
	now.State, now.Winner, now.How, now.Ask, now.Deadline = "over", winner, how, ask1{}, 0
	if how == "void" || len(now.Moves) == 0 { // nothing was played
		return nil, nil
	}
	steps := []sqlStep{}
	key := now.Room + ":" + itoa(now.Round)
	for seat, who := range now.Seats {
		person := personOf(who)
		if person == "" {
			continue
		}
		color, result := 2-yes(now.Black == seat), "draw"
		if winner == seat {
			result = "won"
		} else if winner >= 0 {
			result = "lost"
		}
		steps = append(steps, keepFinished(person, key, personOf(now.Seats[1-seat]), -1, color, now.Renju, now.Moves, result, how)...)
		if !now.guests() && !now.Helped && !now.Opening && (len(now.Moves)/2 >= fewMoves || how == "five") {
			steps = append(steps, tally(person, peopleFoe, color, now.Renju, result))
		}
	}
	if now.guests() || now.Helped || now.Opening || len(now.Moves)/2 < fewMoves && how != "five" {
		return steps, nil
	}
	scored, err := now.score()
	return append(steps, scored...), err
}

type standing struct{ skill, run, longest int }

// score answers what a game between two people changes for both, once for each game.
func (now *table) score() ([]sqlStep, error) {
	black, white := personOf(now.Seats[now.Black]), personOf(now.Seats[1-now.Black])
	was := map[string]standing{black: {skill: skillAtFirst}, white: {skill: skillAtFirst}}
	found, err := rows(`SELECT person, skill, run, longest FROM players WHERE person IN (?, ?)`, black, white)
	if err != nil {
		return nil, err
	}
	for _, row := range found {
		person, each := "", standing{}
		_ = json.Unmarshal(row[0], &person)
		_ = json.Unmarshal(row[1], &each.skill)
		_ = json.Unmarshal(row[2], &each.run)
		_ = json.Unmarshal(row[3], &each.longest)
		was[person] = each
	}
	one, two, week := min(black, white), max(black, white), weekOf(time.Now())
	counted, wins := 0, map[string]int{}
	if found, err = rows(`SELECT scored, one_won, two_won FROM pairs WHERE one = ? AND two = ? AND week = ?`, one, two, week); err != nil {
		return nil, err
	}
	if len(found) == 1 {
		oneWon, twoWon := 0, 0
		_ = json.Unmarshal(found[0][0], &counted)
		_ = json.Unmarshal(found[0][1], &oneWon)
		_ = json.Unmarshal(found[0][2], &twoWon)
		wins[one], wins[two] = oneWon, twoWon
	}
	result, edge, winner := 0.5, 100, ""
	if now.Renju {
		edge = 30
	}
	// The better both play, the more moving first is worth.
	if now.Swap {
		edge = -min(200, max(0, (was[black].skill+was[white].skill)/2-skillAtFirst)/3) // the choice evens it out
	}
	edge += min(200, max(0, (was[black].skill+was[white].skill)/2-skillAtFirst)/3)
	if now.Winner == now.Black {
		result, winner = 1, black
	} else if now.Winner >= 0 {
		result, winner = 0, white
	}
	after := map[string]int{black: was[black].skill, white: was[white].skill}
	if counted < scoredAWeek {
		after[black], after[white] = skillAfter(was[black].skill, was[white].skill, edge, result)
	}
	now.Gain = &[2]int{}
	now.Gain[now.Black], now.Gain[1-now.Black] = after[black]-was[black].skill, after[white]-was[white].skill
	steps := []sqlStep{}
	for _, person := range []string{black, white} {
		each := was[person]
		if person == winner {
			each.run++
		} else {
			each.run = 0
		}
		each.longest = max(each.longest, each.run)
		steps = append(steps, sqlExec(`INSERT INTO players (person, skill, scored, games, wins, run, longest, lost) VALUES (?1, ?2, 1, 1, ?3, ?4, ?5, ?6)
			ON CONFLICT (person) DO UPDATE SET skill = ?2, scored = scored + 1, games = games + 1, wins = wins + ?3, run = ?4, longest = ?5, lost = lost + ?6`,
			person, after[person], yes(person == winner), each.run, each.longest, yes(winner != "" && person != winner)))
	}
	if winner != "" {
		if wins[winner] < winsAWeek {
			loser := black
			if winner == black {
				loser = white
			}
			steps = append(steps, weekPlayed(week, winner, 1, 0, 0), weekPlayed(week, loser, 0, 0, 1))
		}
		wins[winner]++
	}
	return append(steps, sqlExec(`INSERT INTO pairs (one, two, black, week, scored, one_won, two_won) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
		ON CONFLICT (one, two) DO UPDATE SET black = ?3, week = ?4, scored = ?5, one_won = ?6, two_won = ?7`,
		one, two, black, week, counted+1, wins[one], wins[two])), nil
}

// said is what a screen sends the room.
type said struct {
	N    string `json:"n"` // the screen's own mark, given back with the answer
	Do   string `json:"do"`
	Turn int    `json:"turn"`
	At   int    `json:"at"`
	What string `json:"what"`
}

// shownSeat, shown: the table as every screen in the room may see it. No one's
// ID or name is in it, as a guest reads it too.
type shownSeat struct {
	Kind   string `json:"kind"` // person, guest or ""
	Stand  bool   `json:"stand"`
	Silent int64  `json:"silent"`         // seconds
	Free   bool   `json:"free,omitempty"` // a guest's whose screen is gone: another may sit down
}
type shown struct {
	V        int          `json:"v"`
	State    string       `json:"state"`
	Round    int          `json:"round"`
	Seats    [2]shownSeat `json:"seats"`
	Swap     bool         `json:"swap"`
	Opening  bool         `json:"opening"`
	Opener   int          `json:"opener"`
	Turn     int          `json:"turn"` // the seat to move
	Black    int          `json:"black"`
	Renju    bool         `json:"renju"`
	Clock    int          `json:"clock"`
	Left     int64        `json:"left"` // milliseconds for this move
	Moves    string       `json:"moves"`
	Ask      ask1         `json:"ask"`
	Again    [2]bool      `json:"again"`
	Winner   int          `json:"winner"`
	How      string       `json:"how"`
	Asked    bool         `json:"asked"`
	Listed   bool         `json:"listed"`
	Declined bool         `json:"declined,omitempty"`
	Watch    bool         `json:"watch"`
	Ready    [2]bool      `json:"ready"`
	Tried    [2]bool      `json:"tried"`
	Idle     int64        `json:"idle"` // seconds since the last move
	Gain     *[2]int      `json:"gain,omitempty"`
}

func (now *table) show() *shown {
	silent := now.silent()
	view := &shown{V: now.V, State: now.State, Round: now.Round, Swap: now.Swap, Opening: now.Opening, Opener: now.Opener, Turn: now.turnSeat(), Black: now.Black, Renju: now.Renju, Clock: now.Clock, Moves: now.Moves,
		Ask: now.Ask, Again: now.Again, Winner: now.Winner, How: now.How, Asked: now.Asked != "", Listed: now.Listed, Declined: now.Declined, Watch: now.Watch, Ready: now.Ready, Tried: now.Tried, Idle: time.Now().Unix() - now.Moved, Gain: now.Gain}
	for seat, who := range now.Seats {
		view.Seats[seat] = shownSeat{Stand: now.Stand[seat], Silent: silent[seat]}
		if isPerson(who) {
			view.Seats[seat].Kind = "person"
		} else if who != "" {
			view.Seats[seat].Kind = "guest"
			view.Seats[seat].Free = now.left(seat, silent[seat])
		}
	}
	if now.Deadline > 0 {
		view.Left = max(0, now.Deadline-time.Now().UnixMilli())
	}
	return view
}

type heard struct {
	N     string `json:"n,omitempty"`
	Table *shown `json:"table,omitempty"`
	No    string `json:"no,omitempty"`   // why what N asked wasn't done: a word of the screen's
	Say   *spoke `json:"say,omitempty"`  // a ready-made word someone said
	Gone  bool   `json:"gone,omitempty"` // there is no such table
}
type spoke struct {
	By   int    `json:"by"`
	What string `json:"what"`
}

// room is run for each message a screen sends its room; what it answers goes to everyone there.
//
//go:wasmexport room
func room() int32 {
	from := readTold()
	key := ""
	if from.From.Person != "" {
		key = personKey(from.From.Person)
	} else if from.From.Guest != "" {
		key = "g:" + from.From.Guest
	}
	asked := said{}
	if from.Room == "" || key == "" || len(from.Message) > 1000 || json.Unmarshal([]byte(from.Message), &asked) != nil {
		return fail("This isn't a message of the game's.")
	}
	if len(asked.N) > 40 {
		asked.N = asked.N[:40]
	}
	for try := 0; ; try++ {
		answer, err := hear(from.Room, key, asked)
		if errors.Is(err, errStale) && try < 4 {
			continue
		}
		if errors.Is(err, errNoTable) {
			return output(heard{N: asked.N, Gone: true})
		}
		if err != nil {
			return output(heard{N: asked.N, No: "failed"})
		}
		if asked.Do == "hello" || asked.Do == "sit" {
			now, err := readTable(from.Room)
			if err == nil {
				word, _ := json.Marshal(map[string]any{"you": now.seatOf(key)})
				_, _ = roomTell(from.Room, string(word), "", []roomSender{{Person: from.From.Person, Guest: from.From.Guest}})
			}
		}
		return output(answer)
	}
}

func hear(room, key string, asked said) (heard, error) {
	answer := heard{N: asked.N}
	now, err := readTable(room)
	if err != nil {
		return answer, err
	}
	seat := now.seatOf(key)
	if err := isHere(room, key); err != nil {
		return answer, err
	}
	if asked.Do == "say" {
		if len(asked.What) > 0 && len(asked.What) <= 12 && seat >= 0 && maySay(room, key) {
			answer.Say = &spoke{By: seat, What: asked.What}
		}
		return answer, nil
	}
	no, steps, changed, err := now.does(key, seat, asked)
	if err != nil {
		return answer, err
	}
	answer.No = no
	if changed {
		if err := keepTable(now, steps...); err != nil {
			return answer, err
		}
		now.tellOther(seat, asked.Do)
	}
	answer.Table = now.show()
	return answer, nil
}

// does carries out what a screen asked, on the table in memory. It answers why
// not, what is to be kept beside the table, and whether anything changed.
func (now *table) does(key string, seat int, asked said) (no string, steps []sqlStep, changed bool, err error) {
	free := now.Seats[1] == "" && now.State == "waiting"
	switch asked.Do {
	case "hello", "here":
		// Whoever comes by the link sits down where a seat is free; one asked by name says so first.
		if asked.Do == "hello" && seat < 0 && free && now.Asked == "" {
			now.Seats[1] = key
			now.begin(now.firstBlack())
			return "", nil, true, nil
		}
		return "", nil, false, nil
	case "sit":
		if seat >= 0 {
			if !now.Stand[seat] {
				return "", nil, false, nil
			}
			now.Stand[seat] = false
			return "", nil, true, nil
		}
		if free && (now.Asked == "" || now.Asked == key) {
			now.Seats[1] = key
			now.begin(now.firstBlack())
			return "", nil, true, nil
		}
		silent := now.silent()
		for each, who := range now.Seats { // a guest who isn't coming back leaves the seat to another
			if who != "" && !isPerson(who) && (silent[each] > seatLet || !isPerson(key) && now.left(each, silent[each])) { // at once only to a guest: it is most often the same one, come back by the link
				now.Seats[each], now.Stand[each] = key, false
				return "", nil, true, nil
			}
		}
		return "taken", nil, false, nil
	}
	if seat < 0 {
		return "watching", nil, false, nil
	}
	if now.State == "over" {
		if asked.Do != "again" {
			return "over", nil, false, nil
		}
		now.Again[seat] = true
		if now.Again[1-seat] {
			now.begin(now.next())
			if now.Clock > 0 && now.silent()[1-seat] <= awayAfter { // both are here, and said so
				now.State, now.Ready = "playing", [2]bool{true, true}
				now.startClock()
			}
		}
		return "", nil, true, nil
	}
	if now.State == "waiting" {
		return "waiting", nil, false, nil
	}
	if now.State == "held" {
		switch asked.Do {
		case "ready":
			now.Ready[seat] = true
			if now.silent()[1-seat] > awayAfter {
				now.Ready[1-seat] = false
			}
			if now.Ready[1-seat] {
				now.State = "playing"
				now.startClock()
			}
			return "", nil, true, nil
		case "resign", "void", "stand", "idle":
		default:
			return "held", nil, false, nil
		}
	}
	ends := func(winner int, how string) (string, []sqlStep, bool, error) {
		steps, err := now.end(winner, how)
		return "", steps, true, err
	}
	late := int64(0)
	if now.Deadline > 0 {
		late = time.Now().UnixMilli() - now.Deadline
	}
	switch asked.Do {
	case "place":
		mover := seat
		if now.Stand[1-seat] && now.turnSeat() == 1-seat {
			mover = 1 - seat // the one who stayed sends the computer's move
		}
		if asked.Turn != len(now.Moves)/2 || now.turnSeat() != mover || mover == seat && now.Stand[seat] {
			return "turn", nil, false, nil
		}
		if late > lateBy && late <= lateWithin {
			return ends(1-now.turnSeat(), "time")
		}
		if now.Opening && len(now.Moves)/2 >= openingMoves {
			return "choose", nil, false, nil
		}
		moves := readMoves(now.Moves)
		played, why := replay(moves, now.Renju)
		if why == "" {
			why = played.play(asked.At)
		}
		if why != "" {
			return why, nil, false, nil
		}
		now.Moves, now.Ask, now.Tried = written(played.moves), ask1{}, [2]bool{}
		if played.winner != 0 {
			return ends(mover, "five")
		}
		if played.full {
			return ends(-1, "full")
		}
		now.startClock()
		return "", nil, true, nil
	case "pick":
		if !now.Opening || len(now.Moves)/2 < openingMoves || now.turnSeat() != seat && !now.Stand[1-seat] || asked.What != "black" && asked.What != "white" {
			return "not", nil, false, nil
		}
		picks := now.turnSeat()
		now.Opening, now.Black = false, picks
		if asked.What == "white" {
			now.Black = 1 - picks
		}
		now.startClock()
		return "", nil, true, nil
	case "ask":
		if now.Opening {
			return "not", nil, false, nil
		}
		if asked.What != "undo" && asked.What != "draw" || asked.What == "undo" && len(now.Moves)/2 < now.back(seat)+openingMoves*yes(now.Swap) {
			return "not", nil, false, nil
		}
		if now.Stand[1-seat] || now.Tried[seat] {
			return "asked", nil, false, nil
		}
		now.Tried[seat] = true
		now.Ask = ask1{What: asked.What, By: seat}
		return "", nil, true, nil
	case "yes", "no":
		if now.Ask.What == "" || asked.Do == "yes" && now.Ask.By == seat {
			return "", nil, false, nil
		}
		what, by := now.Ask.What, now.Ask.By
		now.Ask = ask1{}
		if asked.Do == "no" {
			return "", nil, true, nil
		}
		if what == "draw" {
			return ends(-1, "draw")
		}
		if back := 2 * now.back(by); len(now.Moves) >= back {
			now.Moves = now.Moves[:len(now.Moves)-back]
		}
		now.Tried = [2]bool{}
		now.startClock()
		return "", nil, true, nil
	case "resign":
		return ends(1-seat, "resigned")
	case "late":
		if late <= 0 {
			return "", nil, false, nil
		}
		if late <= lateWithin {
			return ends(1-now.turnSeat(), "time")
		}
		now.hold() // no one was there: it waits for both
		return "", nil, true, nil
	case "idle":
		waited := now.turnSeat() != seat
		if now.State == "held" && now.Ready[seat] != now.Ready[1-seat] { // the one who came back and is ready
			waited = now.Ready[seat]
		}
		if now.guests() || now.State == "playing" && now.Clock > 0 || now.short() || !waited || time.Now().Unix()-now.Moved < idleWins {
			return "early", nil, false, nil
		}
		return ends(seat, "idle")
	case "void", "stand":
		if !now.guests() || now.silent()[1-seat] <= seatKept {
			return "early", nil, false, nil
		}
		if asked.Do == "void" {
			if len(now.Moves)/2 >= fewMoves && now.silent()[1-seat] <= voidAfter {
				return "early", nil, false, nil
			}
			return ends(-1, "void")
		}
		now.Stand[1-seat], now.Helped, now.Ask, now.State = true, true, ask1{}, "playing"
		now.startClock()
		return "", nil, true, nil
	}
	return "not", nil, false, nil
}

// back is how many moves are taken back so that a seat moves again.
func (now *table) back(seat int) int {
	if now.turnSeat() == seat {
		return 2
	}
	return 1
}

// short says that a game hardly began: a clock's that stopped then is let go of.
func (now *table) short() bool { return now.Clock > 0 && len(now.Moves)/2 < fewMoves }

// closeIdle ends the games of days no one ended, as the one who waited could have.
func closeIdle() error {
	found, err := rows(`SELECT room, v, data FROM tables WHERE state IN ('playing', 'held') AND touched < ? LIMIT 5`, time.Now().Unix()-idleEnds)
	if err != nil {
		return err
	}
	for _, row := range found {
		now := tableOf(row)
		if now.guests() || now.short() {
			if err := dropTable(now.Room); err != nil {
				return err
			}
			continue
		}
		steps, err := now.end(1-now.turnSeat(), "idle")
		if err != nil {
			return err
		}
		if err := keepTable(now, steps...); err != nil && !errors.Is(err, errStale) {
			return err
		}
	}
	return nil
}

// tellOther sends a notice to the other person, if they want them and aren't looking.
func (now *table) tellOther(seat int, did string) {
	switch did {
	case "hello", "sit": // someone sat down at the second seat
		seat = 1
	case "place", "pick", "resign", "yes", "idle":
	default:
		return
	}
	if seat < 0 {
		return
	}
	other := personOf(now.Seats[1-seat])
	if other == "" || now.Clock > 0 && now.State == "playing" || now.silent()[1-seat] <= awayAfter {
		return
	}
	say := ""
	if now.State == "over" {
		say = "notice.over"
	} else if now.State == "held" {
		say = "notice.sat"
	} else if now.turnSeat() == 1-seat {
		say = "notice.turn"
	}
	if say != "" {
		tellIfWanted(other, say, "table/"+now.Room)
	}
}

func tellIfWanted(person, say, open string) {
	if found, err := rows(`SELECT 1 FROM players WHERE person = ? AND tell = 1`, person); err == nil && len(found) == 1 {
		_ = notifySay([]string{person}, say, map[string]any{}, open)
	}
}
