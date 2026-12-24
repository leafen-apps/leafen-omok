//go:build wasip1

// The worker: it keeps each person's games and is the referee of those between
// two people. The actions are the manifest's; host.go is Leafen's own helper.
package main

import (
	_ "embed"
	"encoding/json"
	"strconv"
	"strings"
	"time"
)

const (
	finishedKept = 200
	learning     = 3  // games in which the screen teaches
	quickMoves   = 13 // a game won in this many moves was no match
	highest      = 20 // the computer's last step, from 0: seven of them, three each
	known        = 9  // the step for someone who knows the game: the first of the fourth
	peopleFoe    = 7  // in a tally, whoever isn't the computer
	climbLosses  = 3  // and a climb is over
	climbBelow   = 4  // steps under one's own, where a climb begins
	ladder       = 2  // how the steps are counted now: 1 had nine
	rankedShown  = 10
	rankedFew    = 3 // fewer people than this, and one is measured against oneself
)

func itoa(n int) string { return strconv.Itoa(n) }

func weekPlayed(week, person string, won, alone, lost int) sqlStep {
	return sqlExec(`INSERT INTO weeks (week, person, won, alone, lost) VALUES (?1, ?2, ?3, ?4, ?5)
		ON CONFLICT (week, person) DO UPDATE SET won = won + ?3, alone = alone + ?4, lost = lost + ?5`, week, person, won, alone, lost)
}

// tally counts a finished game for the person's record: against whom, with which stones and rules.
func tally(person string, foe, color int, renju bool, result string) sqlStep {
	return sqlExec(`INSERT INTO tally (person, foe, color, renju, won, lost, drawn) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
		ON CONFLICT (person, foe, color, renju) DO UPDATE SET won = won + ?5, lost = lost + ?6, drawn = drawn + ?7`,
		person, foe, color, yes(renju), yes(result == "won"), yes(result == "lost"), yes(result == "draw"))
}

// climb is a run of games against the computer, each a step stronger, till three are lost.
type climb struct {
	Step int `json:"step"`
	Won  int `json:"won"`
	Lost int `json:"lost"`
}

func keepFinished(person, key, foe string, step, color int, renju bool, moves, result, how string) []sqlStep {
	return []sqlStep{
		sqlExec(`INSERT INTO finished (person, key, foe, step, color, renju, moves, result, how) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			person, key, foe, step, color, yes(renju), moves, result, how),
		sqlExec(`DELETE FROM finished WHERE person = ? AND id NOT IN (SELECT id FROM finished WHERE person = ? ORDER BY id DESC LIMIT ?)`, person, person, finishedKept),
	}
}

type player struct {
	Step     int             `json:"step"`
	Solo     int             `json:"solo"` // games finished against the computer
	Top      int             `json:"top"`  // the highest step beaten, from 1
	Stamps   int             `json:"stamps"`
	Back     int             `json:"back"` // games won back
	Skill    int             `json:"skill"`
	Scored   int             `json:"scored"`
	Games    int             `json:"games"`
	Wins     int             `json:"wins"`
	Longest  int             `json:"longest"`
	Lost     int             `json:"lost"` // to people
	Nameless bool            `json:"nameless"`
	Tell     bool            `json:"tell"`
	Settings json.RawMessage `json:"settings"`
	Climb    *climb          `json:"climb"`   // the one that goes on
	Climbed  int             `json:"climbed"` // the most won in one
	streak   int
	screen   string
}

func readPlayer(person string) (player, error) {
	now := player{Skill: skillAtFirst, Settings: json.RawMessage("{}")}
	found, err := rows(`SELECT step, solo, top, stamps, back, skill, scored, games, wins, longest, nameless, tell, settings, screen, streak, climb, climbed, lost FROM players WHERE person = ?`, person)
	if err != nil || len(found) == 0 {
		return now, err
	}
	nameless, tell, settings, climbing := 0, 0, "", ""
	for at, to := range []any{&now.Step, &now.Solo, &now.Top, &now.Stamps, &now.Back, &now.Skill, &now.Scored, &now.Games, &now.Wins, &now.Longest, &nameless, &tell, &settings, &now.screen, &now.streak, &climbing, &now.Climbed, &now.Lost} {
		_ = json.Unmarshal(found[0][at], to)
	}
	if climbing != "" {
		now.Climb = &climb{}
		_ = json.Unmarshal([]byte(climbing), now.Climb)
	}
	now.Nameless, now.Tell = nameless == 1, tell == 1
	if json.Valid([]byte(settings)) {
		now.Settings = json.RawMessage(settings)
	}
	return now, nil
}

// alone is a game against the computer, as the screen sends and is given it.
type alone struct {
	ID       string `json:"id"`
	Step     int    `json:"step"`
	Mine     int    `json:"mine"` // the person's color
	Renju    bool   `json:"renju"`
	Moves    string `json:"moves"`
	Chosen   bool   `json:"chosen"` // set up by the person: their own step stays
	Undone   bool   `json:"undone"`
	Resigned bool   `json:"resigned"`
	Of       string `json:"of,omitempty"`   // the finished game this one wins back
	From     int    `json:"from,omitempty"` // and the number of the move it goes on from
	Base     int    `json:"base,omitempty"` // stones set before it began
	Ladder   int    `json:"ladder"`         // how its step is counted
}

// onLadder gives a game its step as it is counted now: a screen that was cut off may still send an old one.
func (game *alone) onLadder() {
	if game.Ladder < ladder && game.Step >= 3 {
		game.Step += 6 * (game.Step / 3)
	}
	game.Ladder = ladder
}

type mine struct {
	Room   string `json:"room"`
	Name   string `json:"name"`
	Kind   string `json:"kind"` // who the other is: person, guest or ""
	State  string `json:"state"`
	Turn   bool   `json:"turn"` // the person's own
	Asks   string `json:"asks"` // "me" where they are asked, "them" where they ask, "no" where they were told no
	Color  int    `json:"color"`
	Round  int    `json:"round,omitempty"` // of a game that is over
	Won    bool   `json:"won,omitempty"`
	Renju  bool   `json:"renju"`
	Clock  int    `json:"clock"`
	Moves  string `json:"moves"`
	Listed bool   `json:"listed"`
	other  string
}

type home struct {
	Player player           `json:"player"`
	Screen string           `json:"screen,omitempty"`
	Same   bool             `json:"same,omitempty"` // no other screen went on since the one that opens it again
	Solo   map[string]alone `json:"solo"`
	Tables []mine           `json:"tables"`
	Open   []mine           `json:"open"`
	Again  int              `json:"again"` // games to win back
	Kept   int              `json:"kept"`  // finished games kept
	Day    puzzle           `json:"day"`
	Else   bool             `json:"elsewhere"`
	Eased  bool             `json:"eased,omitempty"`   // the step went down for the help that ended
	Done   map[string]int   `json:"done"`              // problems and lessons done, by kind
	Live   int              `json:"live"`              // games here that may be watched
	Went   map[string]mark  `json:"went"`              // where each game stands
	Refuse bool             `json:"refused,omitempty"` // another device went on with this game: what was sent isn't kept
	Feats  map[string]int   `json:"feats"`             // what achievements are counted by
}

// mark says at which save a game against the computer stands: N counts them, so that an answer that comes late is known for old.
type mark struct {
	N     int    `json:"n"`
	Mark  string `json:"mark"`
	under string // the save before, where this one only put the computer's answer to it
}

func readWent(person string) (map[string]mark, error) {
	found, err := rows(`SELECT slot, n, mark, under FROM went WHERE person = ?`, person)
	went := map[string]mark{}
	for _, row := range found {
		slot, each := "", mark{}
		for at, to := range []any{&slot, &each.N, &each.Mark, &each.under} {
			_ = json.Unmarshal(row[at], to)
		}
		went[slot] = each
	}
	return went, err
}

// readFeats counts what achievements are given for: everything in it is kept for another reason, too.
func readFeats(person string) (map[string]int, error) {
	found, err := rows(`SELECT 'foe' || foe, sum(won) FROM tally WHERE person = ?1 AND foe < 7 GROUP BY foe
		UNION ALL SELECT 'won', coalesce(sum(won), 0) FROM tally WHERE person = ?1 AND foe < 7
		UNION ALL SELECT 'white', count(DISTINCT foe) FROM tally WHERE person = ?1 AND foe < 7 AND color = 2 AND won > 0
		UNION ALL SELECT 'renju', count(DISTINCT foe) FROM tally WHERE person = ?1 AND foe < 7 AND renju = 1 AND won > 0
		UNION ALL SELECT kind || CASE WHEN kind = 'lesson' THEN '' WHEN number < 250 THEN 'F' WHEN number < 400 THEN 'T' WHEN number < 500 THEN 'H' ELSE 'B' END AS part, count(*) FROM done WHERE person = ?1 GROUP BY part
		UNION ALL SELECT 'days', count(*) FROM solved WHERE person = ?1
		UNION ALL SELECT 'dayrun', coalesce(max(many), 0) FROM (SELECT count(*) AS many FROM (SELECT day - row_number() OVER (ORDER BY day) AS start FROM solved WHERE person = ?1) GROUP BY start)`, person)
	feats := map[string]int{}
	for _, row := range found {
		key, count := "", 0
		_ = json.Unmarshal(row[0], &key)
		_ = json.Unmarshal(row[1], &count)
		feats[key] = count
	}
	return feats, err
}

func readHome(person, screen string) (home, error) {
	now := home{Solo: map[string]alone{}, Tables: []mine{}, Open: []mine{}, Done: map[string]int{}}
	var err error
	if now.Player, err = readPlayer(person); err != nil {
		return now, err
	}
	now.Else = now.Player.screen != screen
	found, err := rows(`SELECT slot, game FROM solo WHERE person = ?`, person)
	if err != nil {
		return now, err
	}
	for _, row := range found {
		slot, text, each := "", "", alone{}
		_ = json.Unmarshal(row[0], &slot)
		_ = json.Unmarshal(row[1], &text)
		_ = json.Unmarshal([]byte(text), &each)
		now.Solo[slot] = each
	}
	if now.Went, err = readWent(person); err != nil {
		return now, err
	}
	if now.Feats, err = readFeats(person); err != nil {
		return now, err
	}
	key := personKey(person)
	if found, err = rows(`SELECT room, v, data FROM tables WHERE (state <> 'over' OR touched > ?2 AND asked = '') AND (first = ?1 OR second = ?1 OR asked = ?1 OR listed = 1 AND state = 'waiting')
		ORDER BY touched DESC LIMIT 60`, key, time.Now().Unix()-overLasts); err != nil {
		return now, err
	}
	people := []string{}
	for _, row := range found {
		table := tableOf(row)
		seat := table.seatOf(key)
		each := mine{Room: table.Room, State: table.State, Renju: table.Renju, Clock: table.Clock, Moves: table.Moves, Listed: table.Listed}
		if table.State == "over" { // ended while they may have been away
			if seat < 0 || table.How == "void" {
				continue
			}
			each.Round, each.Won = table.Round, table.Winner == seat
		}
		other := table.Seats[0]
		if seat == 0 {
			other = table.Seats[1]
			if table.Asked != "" {
				other = table.Asked
				each.Asks = "them"
			} else if table.Declined {
				each.Asks = "no"
			}
		} else if table.Asked == key {
			each.Asks = "me"
		}
		if each.other = personOf(other); each.other != "" {
			each.Kind = "person"
			people = append(people, each.other)
		} else if other != "" {
			each.Kind = "guest"
		}
		if (table.State == "playing" || table.State == "held") && seat >= 0 {
			each.Turn = table.turnSeat() == seat
			if !table.Opening {
				each.Color = 2 - yes(table.Black == seat)
			}
		}
		if seat < 0 && each.Asks == "" {
			each.other = "" // who waits is told once they sit
			now.Open = append(now.Open, each)
		} else {
			now.Tables = append(now.Tables, each)
		}
	}
	names := map[string]string{}
	if len(people) > 0 {
		if names, err = peopleNames(people...); err != nil {
			return now, err
		}
	}
	for at := range now.Tables {
		now.Tables[at].Name = names[now.Tables[at].other]
	}
	if found, err = rows(`SELECT count(*), coalesce(sum(again = 1), 0) FROM finished WHERE person = ?`, person); err != nil {
		return now, err
	}
	_ = json.Unmarshal(found[0][0], &now.Kept)
	_ = json.Unmarshal(found[0][1], &now.Again)
	if found, err = rows(`SELECT kind, count(*) FROM done WHERE person = ? GROUP BY kind`, person); err != nil {
		return now, err
	}
	for _, row := range found {
		kind, count := "", 0
		_ = json.Unmarshal(row[0], &kind)
		_ = json.Unmarshal(row[1], &count)
		now.Done[kind] = count
	}
	if found, err = rows(`SELECT count(*) FROM tables WHERE watch = 1 AND state = 'playing' AND touched > ?1 AND first <> ?2 AND second <> ?2`, time.Now().Unix()-watchedFor, key); err != nil {
		return now, err
	}
	_ = json.Unmarshal(found[0][0], &now.Live)
	now.Day, err = readPuzzle(person, today())
	return now, err
}

const (
	noPerson = "This is for people with an account."
	noInput  = "The game couldn't read that."
	noRead   = "The game couldn't be read. Try again in a moment."
	noKeep   = "The game couldn't be saved. Try again in a moment."
)

// asked reads an action's person and input.
func asked(input any) (told, string) {
	from := readTold()
	theirs := struct{ Today *int }{}
	_ = json.Unmarshal(from.Input, &theirs)
	setToday(theirs.Today)
	if from.Person == nil {
		return from, noPerson
	}
	if input != nil && len(from.Input) > 0 && json.Unmarshal(from.Input, input) != nil {
		return from, noInput
	}
	return from, ""
}

func answerHome(person, screen string) int32 {
	now, err := readHome(person, screen)
	if err != nil {
		return fail(noRead)
	}
	return output(now)
}

// open makes this the screen that goes on with the person's games against the computer.
//
//go:wasmexport open
func open() int32 {
	input := struct{ Before string }{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	was, err := readPlayer(from.Person.ID)
	if err != nil {
		return fail(noRead)
	}
	// A screen's name ends in the one it came from, so that an answer that got lost, and is asked for again, is known for the same.
	first := func(name string) string { name, _, _ = strings.Cut(name, "<"); return name }
	_, came, _ := strings.Cut(was.screen, "<")
	same := was.screen != "" && input.Before != "" && (first(input.Before) == first(was.screen) || first(input.Before) == came)
	screen := roomName()
	if same {
		screen += "<" + first(input.Before)
	}
	if err := exec(`INSERT INTO players (person, screen) VALUES (?, ?) ON CONFLICT (person) DO UPDATE SET screen = excluded.screen`, from.Person.ID, screen); err != nil {
		return fail(noKeep)
	}
	_ = closeIdle()
	_ = tidyTables()
	now, err := readHome(from.Person.ID, screen)
	if err != nil {
		return fail(noRead)
	}
	now.Screen, now.Same = screen, same
	return output(now)
}

//go:wasmexport look
func look() int32 {
	input := struct{ Screen string }{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	return answerHome(from.Person.ID, input.Screen)
}

// save keeps a game against the computer after each move, and closes it once it ended.
//
//go:wasmexport save
func save() int32 {
	input := struct {
		Screen string `json:"screen"`
		Slot   string `json:"slot"`
		Game   alone  `json:"game"`
		// A save's own mark, and those it was played on after: the last the
		// server told, and the screen's own that it had no answer to.
		Mark   string   `json:"mark"`
		After  []string `json:"after"`
		Answer bool     `json:"answer"` // all that is new is what the computer put
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	game, person := input.Game, from.Person.ID
	game.onLadder()
	pair := input.Slot == "pair" // two at one screen: no step, and black's side of it is kept
	if pair && (game.Step != pairStep || game.Mine != black) || !pair && game.Step < 0 || game.Base < 0 || game.Base > 2*openingMoves ||
		input.Slot != "main" && input.Slot != "chosen" && input.Slot != "back" && input.Slot != "climb" && !pair || (input.Slot == "chosen") != game.Chosen || len(game.ID) < 8 || len(game.ID) > 40 || game.Mine != black && game.Mine != white ||
		len(input.Mark) > 40 || len(input.After) > 600 || game.Step > highest || len(game.Moves) > 2*points || len(game.Of) > 80 || (input.Slot == "back") != (game.Of != "") {
		return fail(noInput)
	}
	now, err := readPlayer(person)
	if err != nil {
		return fail(noRead)
	}
	if input.Mark == "" && now.screen != input.Screen { // a screen from before there were marks
		return answerHome(person, input.Screen)
	}
	went, err := readWent(person)
	if err != nil {
		return fail(noRead)
	}
	if stands := went[input.Slot]; input.Mark == "" && stands.Mark != "" && !strings.HasPrefix(stands.Mark, "old:") {
		// A screen of before there were marks, and one of now that played since: the later one stands, unless this goes on from it.
		if goesOn, err := follows(person, input.Slot, nil, mark{}, game); err != nil {
			return fail(noRead)
		} else if !goesOn {
			now, err := readHome(person, input.Screen)
			if err != nil {
				return fail(noRead)
			}
			now.Else = true
			return output(now)
		}
	}
	refused := func() int32 {
		now, err := readHome(person, input.Screen)
		if err != nil {
			return fail(noRead)
		}
		now.Refuse = true
		return output(now)
	}
	stands, apart := went[input.Slot], false
	if input.Mark != "" && stands.Mark == input.Mark { // its answer was lost
		return answerHome(person, input.Screen)
	}
	played, why := replay(readMoves(game.Moves), game.Renju)
	if why != "" {
		return fail("The rules don't allow a move of this game.")
	}
	// The one game an answer got lost for is sent again: it was counted then.
	key := "c:" + game.ID
	if found, err := rows(`SELECT moves FROM finished WHERE person = ? AND key = ?`, person, key); err != nil {
		return fail(noRead)
	} else if len(found) == 1 {
		moves := ""
		if _ = json.Unmarshal(found[0][0], &moves); input.Mark != "" && moves != game.Moves { // it ended another way on another device
			return refused()
		}
		return answerHome(person, input.Screen)
	}
	ends := played.over() || game.Resigned || played.dead() // one nobody can win any more is drawn
	if input.Mark != "" {
		goesOn, err := follows(person, input.Slot, input.After, stands, game)
		if err != nil {
			return fail(noRead)
		}
		if !goesOn {
			// Another device went on with what is kept there. A game of its own that was played to its end is counted all the same, beside it.
			if held, err := heldGame(person, input.Slot); err != nil {
				return fail(noRead)
			} else if !ends || held.ID == game.ID || game.Resigned && !played.over() {
				return refused()
			}
			apart = true
		}
	}
	if input.Slot == "climb" && !apart {
		if now.Climb == nil {
			now.Climb = &climb{Step: max(0, now.Step-climbBelow)}
		}
		if game.Step != now.Climb.Step || game.Undone {
			return fail(noInput)
		}
	}
	steps, eased := []sqlStep{}, false
	if !apart {
		if input.Mark == "" {
			input.Mark = "old:" + roomName()
		}
		under := ""
		if input.Answer && !ends {
			under = stands.Mark
		}
		steps = append(steps, sqlExec(`INSERT INTO went (person, slot, n, mark, under) VALUES (?1, ?2, 1, ?3, ?4) ON CONFLICT (person, slot) DO UPDATE SET n = n + 1, mark = ?3, under = ?4`, person, input.Slot, input.Mark, under))
	}
	if !ends {
		text, _ := json.Marshal(game)
		steps = append(steps, sqlExec(`INSERT INTO solo (person, slot, game) VALUES (?, ?, ?) ON CONFLICT (person, slot) DO UPDATE SET game = excluded.game`, person, input.Slot, string(text)))
		if input.Slot == "climb" {
			begun, _ := json.Marshal(now.Climb)
			steps = append(steps, sqlExec(`UPDATE players SET climb = ? WHERE person = ?`, string(begun), person))
		}
	} else {
		result, how := "draw", "full"
		if game.Resigned && !played.over() && !played.dead() {
			result, how = "lost", "resigned"
		} else if played.winner == byte(game.Mine) {
			result, how = "won", "five"
		} else if played.winner != 0 {
			result, how = "lost", "five"
		}
		if !apart {
			steps = append(steps, sqlExec(`DELETE FROM solo WHERE person = ? AND slot = ?`, person, input.Slot))
		}
		if input.Slot == "back" {
			if result == "won" {
				steps = append(steps, sqlExec(`UPDATE players SET back = back + (SELECT count(*) FROM finished WHERE person = ?1 AND key = ?2 AND again = 1) WHERE person = ?1`, person, game.Of),
					sqlExec(`UPDATE finished SET again = 2 WHERE person = ? AND key = ? AND again = 1`, person, game.Of))
			}
		} else if pair {
			if how == "five" || how == "full" { // one let go of is only let go of
				steps = append(steps, keepFinished(person, key, "", pairStep, black, game.Renju, game.Moves, result, how)...)
			}
		} else {
			if how == "resigned" && len(played.moves) < fewMoves && input.Slot != "climb" { // hardly begun: as if it never was
				if _, err := sqlBatch(steps...); err != nil {
					return fail(noKeep)
				}
				return answerHome(person, input.Screen)
			}
			begun := how != "resigned" || len(played.moves) >= fewMoves
			if begun && !game.Undone {
				steps = append(steps, tally(person, game.Step/3, game.Mine, game.Renju, result))
			}
			if begun {
				steps = append(steps, keepFinished(person, key, "", game.Step, game.Mine, game.Renju, game.Moves, result, how)...)
			}
			main, to, top, stamps, streak := input.Slot == "main", game.Step, now.Top, now.Stamps, now.streak
			if counts := !game.Undone || main && now.Solo < learning; counts && result == "won" {
				if to++; streak > 0 {
					to++ // won before it, too: two at a time
				}
				if streak > 0 && how == "five" && len(played.moves) <= quickMoves {
					to++ // and over before it began: this one was too weak by far
				}
				streak++
				if top = max(top, game.Step+1); game.Step == highest {
					stamps |= 1 | yes(game.Mine == white)<<1 | yes(game.Renju)<<2
				}
			} else if counts && result == "lost" {
				to--
				streak = 0
			}
			if (now.Solo+1 == learning || now.Solo+1 == 2*learning) && result != "won" { // whoever wins never meets a weaker one for it
				to, eased = to-2, main && to > 0 // the screen helps less from here on: easier for that
			}
			if !main || apart {
				to, streak = now.Step, now.streak
			}
			climbing, climbed := now.Climb, now.Climbed
			if input.Slot == "climb" && !apart {
				if result == "won" {
					climbing.Won++
					climbing.Step = min(highest, climbing.Step+1)
				} else if result == "lost" {
					climbing.Lost++
				}
				if climbed = max(climbed, climbing.Won); climbing.Lost >= climbLosses {
					climbing = nil
				}
			}
			kept := ""
			if climbing != nil {
				text, _ := json.Marshal(climbing)
				kept = string(text)
			}
			steps = append(steps, sqlExec(`UPDATE players SET step = ?, top = ?, stamps = ?, solo = solo + ?, streak = ?, climb = ?, climbed = ? WHERE person = ?`, min(highest, max(0, to)), top, stamps, yes(main), streak, kept, climbed, person))
			if result == "won" {
				steps = append(steps, weekPlayed(weekOf(time.Now()), person, 0, 1, 0))
			}
		}
	}
	if len(steps) == 0 {
		return answerHome(person, input.Screen)
	}
	if _, err := sqlBatch(steps...); err != nil {
		return fail(noKeep)
	}
	after, err := readHome(person, input.Screen)
	if err != nil {
		return fail(noRead)
	}
	after.Eased = eased && !apart
	return output(after)
}

// follows says whether a game goes on from what is kept there: no other device played since the screen that sends it last heard.
func follows(person, slot string, after []string, stands mark, game alone) (bool, error) {
	if stands.Mark != "" {
		for _, each := range after {
			if each != "" && (each == stands.Mark || each == stands.under) {
				return true, nil
			}
		}
		held, err := heldGame(person, slot)
		return held.ID == game.ID && held.Moves == game.Moves, err // the very same is no other
	}
	// Kept before there were marks: it is the one that was there, or further on.
	held, err := heldGame(person, slot)
	return held.ID == "" || held.ID == game.ID && strings.HasPrefix(game.Moves, held.Moves) || len(after) > 0 && after[0] == "first:"+held.ID+":"+held.Moves, err
}

func heldGame(person, slot string) (alone, error) {
	held, text := alone{}, ""
	found, err := rows(`SELECT game FROM solo WHERE person = ? AND slot = ?`, person, slot)
	if err == nil && len(found) == 1 {
		_ = json.Unmarshal(found[0][0], &text)
		_ = json.Unmarshal([]byte(text), &held)
	}
	return held, err
}

// settle keeps which move decided a finished game, as the screen found it: it is for looking back on, and counts for nothing.
//
//go:wasmexport settle
func settle() int32 {
	input := struct {
		Key           string
		Turn, Instead int
		Why           string
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	if input.Turn < 0 || input.Turn >= points || input.Instead < -1 || input.Instead >= points || input.Why == "" || len(input.Why) > 12 {
		return fail(noInput)
	}
	if err := exec(`UPDATE finished SET turn = ?, instead = ?, why = ?, again = CASE WHEN result = 'lost' THEN 1 ELSE 0 END
		WHERE person = ? AND key = ? AND turn = -1 AND how = 'five' AND length(moves) / 2 > ?`, input.Turn, input.Instead, input.Why, from.Person.ID, input.Key, input.Turn); err != nil {
		return fail(noKeep)
	}
	return output(map[string]bool{"ok": true})
}

type kept struct {
	Key     string `json:"key"`
	Name    string `json:"name"`
	Kind    string `json:"kind"` // computer, person, guest or pair
	Step    int    `json:"step"`
	Color   int    `json:"color"`
	Renju   bool   `json:"renju"`
	Moves   string `json:"moves"`
	Result  string `json:"result"`
	How     string `json:"how"`
	Turn    int    `json:"turn"`
	Instead int    `json:"instead"`
	Why     string `json:"why"`
	Again   int    `json:"again"` // 1 to win back, 2 won back
	foe     string
}

//go:wasmexport games
func games() int32 {
	from, no := asked(nil)
	if no != "" {
		return fail(no)
	}
	found, err := rows(`SELECT key, foe, step, color, renju, moves, result, how, turn, instead, why, again FROM finished WHERE person = ? ORDER BY id DESC`, from.Person.ID)
	if err != nil {
		return fail(noRead)
	}
	list, people := []kept{}, []string{}
	for _, row := range found {
		each, renju := kept{}, 0
		for at, to := range []any{&each.Key, &each.foe, &each.Step, &each.Color, &renju, &each.Moves, &each.Result, &each.How, &each.Turn, &each.Instead, &each.Why, &each.Again} {
			_ = json.Unmarshal(row[at], to)
		}
		each.Renju, each.Kind = renju == 1, "guest"
		if each.Step >= 0 {
			each.Kind = "computer"
		} else if each.Step == pairStep {
			each.Kind = "pair"
		} else if each.foe != "" {
			each.Kind = "person"
			people = append(people, each.foe)
		}
		list = append(list, each)
	}
	names := map[string]string{}
	if len(people) > 0 {
		if names, err = peopleNames(people...); err != nil {
			return fail(noRead)
		}
	}
	for at := range list {
		list[at].Name = names[list[at].foe]
	}
	return output(map[string]any{"games": list})
}

// drop deletes one finished game, or every record of the person's.
//
//go:wasmexport drop
func drop() int32 {
	input := struct {
		Key    string
		All    bool
		Screen string
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	person, err := from.Person.ID, error(nil)
	if input.All {
		_, err = sqlBatch(
			sqlExec(`DELETE FROM finished WHERE person = ?`, person),
			sqlExec(`DELETE FROM weeks WHERE person = ?`, person),
			sqlExec(`DELETE FROM solved WHERE person = ?`, person),
			sqlExec(`DELETE FROM done WHERE person = ?`, person),
			sqlExec(`DELETE FROM tally WHERE person = ?`, person),
			sqlExec(`DELETE FROM solo WHERE person = ? AND slot = 'back'`, person),
			sqlExec(`UPDATE players SET top = 0, stamps = 0, back = 0, skill = ?, scored = 0, games = 0, wins = 0, lost = 0, run = 0, longest = 0, climbed = 0 WHERE person = ?`, skillAtFirst, person))
	} else {
		err = exec(`DELETE FROM finished WHERE person = ? AND key = ?`, person, input.Key)
	}
	if err != nil {
		return fail(noKeep)
	}
	return answerHome(person, input.Screen)
}

// set keeps the person's settings: what is given alone changes.
//
//go:wasmexport set
func set() int32 {
	input := struct {
		Nameless *bool           `json:"nameless"`
		Tell     *bool           `json:"tell"`
		Knows    bool            `json:"knows"` // they know the game: nothing is taught
		Settings json.RawMessage `json:"settings"`
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	person := from.Person.ID
	steps := []sqlStep{sqlExec(`INSERT INTO players (person) VALUES (?) ON CONFLICT (person) DO NOTHING`, person)}
	if input.Nameless != nil {
		steps = append(steps, sqlExec(`UPDATE players SET nameless = ? WHERE person = ?`, yes(*input.Nameless), person))
	}
	if input.Tell != nil {
		steps = append(steps, sqlExec(`UPDATE players SET tell = ? WHERE person = ?`, yes(*input.Tell), person))
	}
	if input.Knows {
		steps = append(steps, sqlExec(`UPDATE players SET solo = max(solo, 100), step = max(step, ?) WHERE person = ? AND solo < 7`, known, person))
	}
	if text := strings.TrimSpace(string(input.Settings)); strings.HasPrefix(text, "{") && len(text) <= 2000 {
		steps = append(steps, sqlExec(`UPDATE players SET settings = json_patch(settings, ?) WHERE person = ?`, text, person))
	}
	if _, err := sqlBatch(steps...); err != nil {
		return fail(noKeep)
	}
	now, err := readPlayer(person)
	if err != nil {
		return fail(noRead)
	}
	return output(map[string]any{"player": now})
}

// invite sets a table: for whoever comes by its link, for a person asked, or with a seat open to anyone here.
//
//go:wasmexport invite
func invite() int32 {
	input := struct {
		Renju  bool   `json:"renju"`
		Swap   bool   `json:"swap"`
		Clock  int    `json:"clock"`
		Person string `json:"person"`
		Listed bool   `json:"listed"`
		Watch  bool   `json:"watch"` // whoever is here may look on
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	person := from.Person.ID
	if !clocks[input.Clock] || input.Person == person || input.Person != "" && input.Listed {
		return fail(noInput)
	}
	if held, err := tablesHeld(person); err != nil {
		return fail(noRead)
	} else if held >= tablesMost {
		return fail("You have twenty games going. Finish one first.")
	}
	now := &table{Seats: [2]string{personKey(person), ""}, State: "waiting", Listed: input.Listed, Watch: input.Watch, Moved: time.Now().Unix(),
		match: match{Renju: input.Renju, Swap: input.Swap, Clock: input.Clock, Winner: -1}}
	if input.Person != "" {
		if may, err := mayUse(input.Person); err != nil || !may[input.Person] {
			return fail("They can't open this game here.")
		}
		now.Asked = personKey(input.Person)
	}
	if err := newTable(now); err != nil {
		return fail(noKeep)
	}
	if input.Person != "" {
		tellIfWanted(input.Person, "notice.asked", "table/"+now.Room)
	}
	return output(map[string]string{"room": now.Room})
}

var clocks = map[int]bool{0: true, 15: true, 30: true, 60: true}

// seek finds a game at once: the seat kept open by whoever is nearest in skill, or one opened for the next who comes.
//
//go:wasmexport seek
func seek() int32 {
	input := struct {
		Renju bool `json:"renju"`
		Clock int  `json:"clock"`
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	person, key := from.Person.ID, personKey(from.Person.ID)
	if !clocks[input.Clock] {
		return fail(noInput)
	}
	if held, err := tablesHeld(person); err != nil {
		return fail(noRead)
	} else if held >= tablesMost {
		return fail("You have twenty games going. Finish one first.")
	}
	mine, err := readPlayer(person)
	if err != nil {
		return fail(noRead)
	}
	found, err := rows(`SELECT room, v, data, coalesce(skill, ?1) FROM tables LEFT JOIN players ON 'p:' || person = first
		WHERE state = 'waiting' AND listed = 1 AND asked = '' ORDER BY abs(coalesce(skill, ?1) - ?2), touched LIMIT 60`, skillAtFirst, mine.Skill)
	if err != nil {
		return fail(noRead)
	}
	for _, row := range found {
		each := tableOf(row)
		if each.Renju != input.Renju || each.Clock != input.Clock {
			continue
		}
		if each.Seats[0] == key { // one's own waits already
			return output(map[string]any{"room": each.Room, "found": false})
		}
		return output(map[string]any{"room": each.Room, "found": true})
	}
	now := &table{Seats: [2]string{key, ""}, State: "waiting", Listed: true, Watch: true, Moved: time.Now().Unix(), match: match{Renju: input.Renju, Clock: input.Clock, Winner: -1}}
	if err := newTable(now); err != nil {
		return fail(noKeep)
	}
	return output(map[string]any{"room": now.Room, "found": false})
}

const (
	watchedFor = 1800 // seconds since the last move, and a game is no longer one to look on at
	watchMost  = 12
)

// live lists the games here that may be watched, the latest moved first.
//
//go:wasmexport live
func live() int32 {
	from, no := asked(nil)
	if no != "" {
		return fail(no)
	}
	key := personKey(from.Person.ID)
	found, err := rows(`SELECT room, v, data FROM tables WHERE watch = 1 AND state = 'playing' AND touched > ? AND first <> ? AND second <> ? ORDER BY touched DESC LIMIT ?`, time.Now().Unix()-watchedFor, key, key, watchMost)
	if err != nil {
		return fail(noRead)
	}
	type seen struct {
		Room  string    `json:"room"`
		Names [2]string `json:"names"` // black's first
		Renju bool      `json:"renju"`
		Clock int       `json:"clock"`
		Moves string    `json:"moves"`
	}
	list, tables, people := []seen{}, []*table{}, []string{}
	for _, row := range found {
		each := tableOf(row)
		tables = append(tables, each)
		people = append(people, personOf(each.Seats[0]), personOf(each.Seats[1]))
	}
	names, err := shownNames(people)
	if err != nil {
		return fail(noRead)
	}
	for _, each := range tables {
		first := each.Black
		if each.Opening {
			first = each.Opener
		}
		list = append(list, seen{Room: each.Room, Renju: each.Renju, Clock: each.Clock, Moves: each.Moves, Names: [2]string{names[personOf(each.Seats[first])], names[personOf(each.Seats[1-first])]}})
	}
	return output(map[string]any{"games": list})
}

// shownNames answers the names of those who let theirs be shown to anyone here.
func shownNames(people []string) (map[string]string, error) {
	asked := []string{}
	for _, person := range people {
		if person == "" {
			continue
		}
		if now, err := readPlayer(person); err != nil {
			return nil, err
		} else if !now.Nameless {
			asked = append(asked, person)
		}
	}
	if len(asked) == 0 {
		return map[string]string{}, nil
	}
	return peopleNames(asked...)
}

const (
	problemsMost = 1000
	kindMost     = 8
)

// did keeps which problems or lessons someone has done. They count for nothing but themselves.
//
//go:wasmexport did
func did() int32 {
	input := struct {
		Kind    string
		Numbers []int
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	if input.Kind != "problem" && input.Kind != "lesson" || len(input.Numbers) == 0 || len(input.Numbers) > 100 {
		return fail(noInput)
	}
	steps := []sqlStep{}
	for _, number := range input.Numbers {
		if number < 0 || number >= problemsMost {
			return fail(noInput)
		}
		steps = append(steps, sqlExec(`INSERT INTO done (person, kind, number) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`, from.Person.ID, input.Kind, number))
	}
	if _, err := sqlBatch(steps...); err != nil {
		return fail(noKeep)
	}
	return output(map[string]bool{"ok": true})
}

// done lists the problems or lessons someone has done.
//
//go:wasmexport done
func done() int32 {
	from, no := asked(nil)
	if no != "" {
		return fail(no)
	}
	found, err := rows(`SELECT kind, number FROM done WHERE person = ? ORDER BY kind, number`, from.Person.ID)
	if err != nil {
		return fail(noRead)
	}
	list := map[string][]int{"problem": {}, "lesson": {}}
	for _, row := range found {
		kind, number := "", 0
		_ = json.Unmarshal(row[0], &kind)
		_ = json.Unmarshal(row[1], &number)
		list[kind] = append(list[kind], number)
	}
	return output(list)
}

// record answers how someone's games went: against each of the computer's players and people, by stones and rules.
//
//go:wasmexport record
func record() int32 {
	from, no := asked(nil)
	if no != "" {
		return fail(no)
	}
	found, err := rows(`SELECT foe, color, renju, won, lost, drawn FROM tally WHERE person = ? ORDER BY foe, color, renju`, from.Person.ID)
	if err != nil {
		return fail(noRead)
	}
	type counted struct {
		Foe   int `json:"foe"`
		Color int `json:"color"`
		Renju int `json:"renju"`
		Won   int `json:"won"`
		Lost  int `json:"lost"`
		Drawn int `json:"drawn"`
	}
	list := []counted{}
	for _, row := range found {
		each := counted{}
		for at, to := range []any{&each.Foe, &each.Color, &each.Renju, &each.Won, &each.Lost, &each.Drawn} {
			_ = json.Unmarshal(row[at], to)
		}
		list = append(list, each)
	}
	return output(map[string]any{"record": list})
}

// withdraw takes back a table no one sat down at, or says no to an invitation.
//
//go:wasmexport withdraw
func withdraw() int32 {
	input := struct{ Room, Screen string }{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	key := personKey(from.Person.ID)
	now, err := readTable(input.Room)
	if err == nil && now.State == "waiting" && now.Asked == key && now.Seats[0] != key { // a no: whoever asked is told, and may ask another way
		now.Asked, now.Declined = "", true
		if err := keepTable(now); err != nil {
			return fail(noKeep)
		}
		word, _ := json.Marshal(heard{Table: now.show()})
		_, _ = roomTellAll(now.Room, string(word), "")
	} else if err == nil && now.State == "waiting" && now.Seats[0] == key {
		if err := dropTable(now.Room); err != nil {
			return fail(noKeep)
		}
		word, _ := json.Marshal(heard{Gone: true})
		_, _ = roomTellAll(now.Room, string(word), "")
	}
	return answerHome(from.Person.ID, input.Screen)
}

// names tells someone with an account who sits at a table. Guests aren't told.
//
//go:wasmexport names
func names() int32 {
	input := struct{ Room string }{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	now, err := readTable(input.Room)
	if err != nil {
		return output(map[string]any{"names": []string{"", ""}, "asked": ""})
	}
	people := []string{}
	for _, key := range []string{now.Seats[0], now.Seats[1], now.Asked} {
		if person := personOf(key); person != "" {
			people = append(people, person)
		}
	}
	key, found := personKey(from.Person.ID), map[string]string{}
	if now.seatOf(key) < 0 && now.Asked != key { // who looks on is told as anyone here is
		found, err = shownNames(people)
	} else if len(people) > 0 {
		found, err = peopleNames(people...)
	}
	if err != nil {
		return fail(noRead)
	}
	return output(map[string]any{"names": []string{found[personOf(now.Seats[0])], found[personOf(now.Seats[1])]}, "asked": found[personOf(now.Asked)]})
}

type placed struct {
	Place int    `json:"place"`
	Name  string `json:"name"` // "" for one who left it out, or whom the reader can't be told
	Score int    `json:"score"`
	Won   int    `json:"won"`
	Lost  int    `json:"lost"`
	Mine  bool   `json:"mine"`
}

func ranking(person, list string, args ...any) ([]placed, error) {
	found, err := rows(`SELECT place, r.person, score, coalesce(nameless, 0), r.won, r.lost FROM (
			SELECT person, score, won, lost, rank() OVER (ORDER BY score DESC) AS place, row_number() OVER (ORDER BY score DESC, person) AS first
			FROM (`+list+`)) r LEFT JOIN players p ON p.person = r.person
		WHERE first <= `+itoa(rankedShown)+` OR r.person = ? ORDER BY first`, append(args, person)...)
	if err != nil {
		return nil, err
	}
	shown, people := []placed{}, []string{}
	for _, row := range found {
		each, who, nameless := placed{}, "", 0
		_ = json.Unmarshal(row[0], &each.Place)
		_ = json.Unmarshal(row[1], &who)
		_ = json.Unmarshal(row[2], &each.Score)
		_ = json.Unmarshal(row[3], &nameless)
		_ = json.Unmarshal(row[4], &each.Won)
		_ = json.Unmarshal(row[5], &each.Lost)
		each.Mine = who == person
		if nameless == 0 {
			each.Name = who // its ID, till the names are read below
			people = append(people, who)
		}
		shown = append(shown, each)
	}
	names := map[string]string{}
	if len(people) > 0 {
		if names, err = peopleNames(people...); err != nil {
			return nil, err
		}
	}
	for at := range shown {
		shown[at].Name = names[shown[at].Name]
	}
	return shown, nil
}

//go:wasmexport ranks
func ranks() int32 {
	from, no := asked(nil)
	if no != "" {
		return fail(no)
	}
	person, week, last := from.Person.ID, weekOf(time.Now()), weekOf(time.Now().AddDate(0, 0, -7))
	now, err := ranking(person, `SELECT person, won AS score, won, lost FROM weeks WHERE week = ? AND won > 0`, week)
	if err != nil {
		return fail(noRead)
	}
	ever, err := ranking(person, `SELECT person, skill AS score, wins AS won, lost FROM players WHERE scored >= 3`)
	if err != nil {
		return fail(noRead)
	}
	found, err := rows(`SELECT coalesce(sum(CASE WHEN week = ?1 THEN won + alone END), 0), coalesce(sum(CASE WHEN week = ?2 THEN won + alone END), 0) FROM weeks WHERE person = ?3`, week, last, person)
	if err != nil {
		return fail(noRead)
	}
	mine := [2]int{}
	_ = json.Unmarshal(found[0][0], &mine[0])
	_ = json.Unmarshal(found[0][1], &mine[1])
	return output(map[string]any{"week": now, "ever": ever, "few": len(now) < rankedFew, "fewEver": len(ever) < rankedFew, "mine": mine})
}

//go:embed puzzles.txt
var puzzleLines string

type puzzle struct {
	Day    int    `json:"day"`
	Fours  int    `json:"fours"`
	Moves  string `json:"moves"`
	Solved bool   `json:"solved"`
	Count  int    `json:"count"` // how many here solved it
}

// here counts days from a Monday, in UTC, as the problems go by the week.
func here() int { return int(time.Now().Unix()/86400) - 4 }

// theirDay is the day it is where the person is, as their screen tells it.
var theirDay int

// setToday takes the day a screen tells, unless it is further than a day from the one here: no clock is.
func setToday(told *int) {
	if theirDay = here(); told != nil && *told >= theirDay-1 && *told <= theirDay+1 {
		theirDay = *told
	}
}

func today() int {
	if theirDay == 0 {
		return here()
	}
	return theirDay
}

// solvedFor is how many days later what was solved while cut off is still taken.
const solvedFor = 8

func puzzleOf(day int) (fours int, moves string) {
	lines := strings.Split(strings.TrimSpace(puzzleLines), "\n")
	line := lines[day%len(lines)]
	return int(line[0] - '0'), line[2:]
}

func readPuzzle(person string, day int) (puzzle, error) {
	now := puzzle{Day: day}
	now.Fours, now.Moves = puzzleOf(day)
	found, err := rows(`SELECT count(*), coalesce(sum(person = ?), 0) FROM solved WHERE day = ?`, person, day)
	if err != nil {
		return now, err
	}
	mine := 0
	_ = json.Unmarshal(found[0][0], &now.Count)
	_ = json.Unmarshal(found[0][1], &mine)
	now.Solved = mine > 0
	return now, nil
}

//go:wasmexport day
func day() int32 {
	input := struct{ Before bool }{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	now, err := readPuzzle(from.Person.ID, today()-yes(input.Before))
	if err != nil {
		return fail(noRead)
	}
	return output(now)
}

// solves says whether moves win a problem by fours alone, each answered where it must be.
func solves(from []int, tries []int) bool {
	now, why := replay(from, false)
	if why != "" || now.over() {
		return false
	}
	mine := now.turn()
	fives := func(color byte) []int {
		found := []int{}
		for point := range points {
			if now.board[point] == 0 {
				now.board[point] = color
				if now.board.five(point, false) {
					found = append(found, point)
				}
				now.board[point] = 0
			}
		}
		return found
	}
	for _, point := range tries {
		if now.play(point) != "" {
			return false
		}
		if now.winner == mine {
			return true
		}
		if len(fives(3-mine)) > 0 {
			return false
		}
		must := fives(mine)
		if len(must) == 0 {
			return false
		}
		if now.play(must[0]) != "" || now.over() {
			return false
		}
	}
	return false
}

//go:wasmexport solve
func solve() int32 {
	input := struct {
		Day   int
		Moves []int
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	if input.Day > today() || input.Day < here()-solvedFor || len(input.Moves) > 40 {
		return fail("That problem's day is over.")
	}
	_, moves := puzzleOf(input.Day)
	if !solves(readMoves(moves), input.Moves) {
		return fail("That isn't a win by fours alone.")
	}
	if err := exec(`INSERT INTO solved (day, person) VALUES (?, ?) ON CONFLICT DO NOTHING`, input.Day, from.Person.ID); err != nil { // all of them stay: how many in a row is something to be proud of
		return fail(noKeep)
	}
	now, err := readPuzzle(from.Person.ID, input.Day)
	if err != nil {
		return fail(noRead)
	}
	return output(now)
}

func main() {}
