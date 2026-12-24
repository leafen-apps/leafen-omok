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
	finishedKept = 40
	learning     = 3 // games in which the screen teaches
	highest      = 8 // the computer's last step, from 0
	rankedShown  = 10
	rankedFew    = 3 // fewer people than this, and one is measured against oneself
)

func itoa(n int) string { return strconv.Itoa(n) }

func weekWon(week, person string, won, alone int) sqlStep {
	return sqlExec(`INSERT INTO weeks (week, person, won, alone) VALUES (?1, ?2, ?3, ?4)
		ON CONFLICT (week, person) DO UPDATE SET won = won + ?3, alone = alone + ?4`, week, person, won, alone)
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
	Nameless bool            `json:"nameless"`
	Tell     bool            `json:"tell"`
	Settings json.RawMessage `json:"settings"`
	screen   string
}

func readPlayer(person string) (player, error) {
	now := player{Skill: skillAtFirst, Settings: json.RawMessage("{}")}
	found, err := rows(`SELECT step, solo, top, stamps, back, skill, scored, games, wins, longest, nameless, tell, settings, screen FROM players WHERE person = ?`, person)
	if err != nil || len(found) == 0 {
		return now, err
	}
	nameless, tell, settings := 0, 0, ""
	for at, to := range []any{&now.Step, &now.Solo, &now.Top, &now.Stamps, &now.Back, &now.Skill, &now.Scored, &now.Games, &now.Wins, &now.Longest, &nameless, &tell, &settings, &now.screen} {
		_ = json.Unmarshal(found[0][at], to)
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
}

type mine struct {
	Room   string `json:"room"`
	Name   string `json:"name"`
	Kind   string `json:"kind"` // who the other is: person, guest or ""
	State  string `json:"state"`
	Turn   bool   `json:"turn"` // the person's own
	Asks   string `json:"asks"` // "me" where they are asked, "them" where they ask
	Color  int    `json:"color"`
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
}

func readHome(person, screen string) (home, error) {
	now := home{Solo: map[string]alone{}, Tables: []mine{}, Open: []mine{}}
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
	key := personKey(person)
	if found, err = rows(`SELECT room, v, data FROM tables WHERE state <> 'over' AND (first = ?1 OR second = ?1 OR asked = ?1 OR listed = 1 AND state = 'waiting')
		ORDER BY touched DESC LIMIT 60`, key); err != nil {
		return now, err
	}
	people := []string{}
	for _, row := range found {
		table := tableOf(row)
		seat := table.seatOf(key)
		each := mine{Room: table.Room, State: table.State, Renju: table.Renju, Clock: table.Clock, Moves: table.Moves, Listed: table.Listed}
		other := table.Seats[0]
		if seat == 0 {
			other = table.Seats[1]
			if table.Asked != "" {
				other = table.Asked
				each.Asks = "them"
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
	screen := roomName()
	if err := exec(`INSERT INTO players (person, screen) VALUES (?, ?) ON CONFLICT (person) DO UPDATE SET screen = excluded.screen`, from.Person.ID, screen); err != nil {
		return fail(noKeep)
	}
	_ = closeIdle()
	_ = tidyTables()
	now, err := readHome(from.Person.ID, screen)
	if err != nil {
		return fail(noRead)
	}
	now.Screen, now.Same = screen, was.screen != "" && was.screen == input.Before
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
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	game, person := input.Game, from.Person.ID
	if input.Slot != "main" && input.Slot != "chosen" && input.Slot != "back" || (input.Slot == "chosen") != game.Chosen || len(game.ID) < 8 || len(game.ID) > 40 || game.Mine != black && game.Mine != white ||
		game.Step < 0 || game.Step > highest || len(game.Moves) > 2*points || len(game.Of) > 80 || (input.Slot == "back") != (game.Of != "") {
		return fail(noInput)
	}
	now, err := readPlayer(person)
	if err != nil {
		return fail(noRead)
	}
	if now.screen != input.Screen {
		return answerHome(person, input.Screen)
	}
	played, why := replay(readMoves(game.Moves), game.Renju)
	if why != "" {
		return fail("The rules don't allow a move of this game.")
	}
	// The one game an answer got lost for is sent again: it was counted then.
	key := "c:" + game.ID
	if found, err := rows(`SELECT 1 FROM finished WHERE person = ? AND key = ?`, person, key); err != nil {
		return fail(noRead)
	} else if len(found) == 1 {
		return answerHome(person, input.Screen)
	}
	steps := []sqlStep{}
	if !played.over() && !game.Resigned {
		text, _ := json.Marshal(game)
		steps = append(steps, sqlExec(`INSERT INTO solo (person, slot, game) VALUES (?, ?, ?) ON CONFLICT (person, slot) DO UPDATE SET game = excluded.game`, person, input.Slot, string(text)))
	} else {
		result, how := "draw", "full"
		if game.Resigned && !played.over() {
			result, how = "lost", "resigned"
		} else if played.winner == byte(game.Mine) {
			result, how = "won", "five"
		} else if played.winner != 0 {
			result, how = "lost", "five"
		}
		steps = append(steps, sqlExec(`DELETE FROM solo WHERE person = ? AND slot = ?`, person, input.Slot))
		if input.Slot == "back" {
			if result == "won" {
				steps = append(steps, sqlExec(`UPDATE players SET back = back + (SELECT count(*) FROM finished WHERE person = ?1 AND key = ?2 AND again = 1) WHERE person = ?1`, person, game.Of),
					sqlExec(`UPDATE finished SET again = 2 WHERE person = ? AND key = ? AND again = 1`, person, game.Of))
			}
		} else {
			if how == "resigned" && len(played.moves) < fewMoves { // hardly begun: as if it never was
				if _, err := sqlBatch(steps...); err != nil {
					return fail(noKeep)
				}
				return answerHome(person, input.Screen)
			}
			steps = append(steps, keepFinished(person, key, "", game.Step, game.Mine, game.Renju, game.Moves, result, how)...)
			to, top, stamps := game.Step, now.Top, now.Stamps
			if counts := !game.Undone || now.Solo < learning; counts && result == "won" {
				to++
				if top = max(top, game.Step+1); game.Step == highest {
					stamps |= 1 | yes(game.Mine == white)<<1 | yes(game.Renju)<<2
				}
			} else if counts && result == "lost" {
				to--
			}
			if now.Solo+1 == learning || now.Solo+1 == 2*learning {
				to-- // the screen helps less from here on: a step easier for that
			}
			if game.Chosen {
				to = now.Step
			}
			steps = append(steps, sqlExec(`UPDATE players SET step = ?, top = ?, stamps = ?, solo = solo + ? WHERE person = ?`, min(highest, max(0, to)), top, stamps, yes(!game.Chosen), person))
			if result == "won" {
				steps = append(steps, weekWon(weekOf(time.Now()), person, 0, 1))
			}
		}
	}
	if _, err := sqlBatch(steps...); err != nil {
		return fail(noKeep)
	}
	return answerHome(person, input.Screen)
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
	Kind    string `json:"kind"` // computer, person or guest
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
			sqlExec(`UPDATE players SET top = 0, stamps = 0, back = 0, skill = ?, scored = 0, games = 0, wins = 0, run = 0, longest = 0 WHERE person = ?`, skillAtFirst, person))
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
		steps = append(steps, sqlExec(`UPDATE players SET solo = max(solo, 100), step = max(step, 3) WHERE person = ? AND solo < 7`, person))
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
	}{}
	from, no := asked(&input)
	if no != "" {
		return fail(no)
	}
	person := from.Person.ID
	if input.Clock != 0 && input.Clock != 30 && input.Clock != 60 || input.Person == person || input.Person != "" && input.Listed {
		return fail(noInput)
	}
	if held, err := tablesHeld(person); err != nil {
		return fail(noRead)
	} else if held >= tablesMost {
		return fail("You have twenty games going. Finish one first.")
	}
	now := &table{Seats: [2]string{personKey(person), ""}, State: "waiting", Listed: input.Listed, Moved: time.Now().Unix(),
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
	if err == nil && now.State == "waiting" && (now.Seats[0] == key || now.Asked == key) {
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
	_ = from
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
	found := map[string]string{}
	if len(people) > 0 {
		if found, err = peopleNames(people...); err != nil {
			return fail(noRead)
		}
	}
	return output(map[string]any{"names": []string{found[personOf(now.Seats[0])], found[personOf(now.Seats[1])]}, "asked": found[personOf(now.Asked)]})
}

type placed struct {
	Place int    `json:"place"`
	Name  string `json:"name"` // "" for one who left it out, or whom the reader can't be told
	Score int    `json:"score"`
	Mine  bool   `json:"mine"`
}

func ranking(person, list string, args ...any) ([]placed, error) {
	found, err := rows(`SELECT place, r.person, score, coalesce(nameless, 0) FROM (
			SELECT person, score, rank() OVER (ORDER BY score DESC) AS place, row_number() OVER (ORDER BY score DESC, person) AS first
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
	now, err := ranking(person, `SELECT person, won AS score FROM weeks WHERE week = ? AND won > 0`, week)
	if err != nil {
		return fail(noRead)
	}
	ever, err := ranking(person, `SELECT person, skill AS score FROM players WHERE scored >= 3`)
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

// today counts days from a Monday, in UTC, as the problems go by the week.
func today() int { return int(time.Now().Unix()/86400) - 4 }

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
	if input.Day != today() && input.Day != today()-1 || len(input.Moves) > 40 {
		return fail("That problem's day is over.")
	}
	_, moves := puzzleOf(input.Day)
	if !solves(readMoves(moves), input.Moves) {
		return fail("That isn't a win by fours alone.")
	}
	if _, err := sqlBatch(
		sqlExec(`INSERT INTO solved (day, person) VALUES (?, ?) ON CONFLICT DO NOTHING`, input.Day, from.Person.ID),
		sqlExec(`DELETE FROM solved WHERE day < ?`, today()-1)); err != nil {
		return fail(noKeep)
	}
	now, err := readPuzzle(from.Person.ID, input.Day)
	if err != nil {
		return fail(noRead)
	}
	return output(now)
}

func main() {}
