//go:build wasip1

package main

// Shared by games, with nothing of this one in it: a table with two seats, in
// a room of its own. It is kept in the app's data, so a game goes on after
// everyone left and after the server started again. What is played at it is
// `match`, which each game defines for itself.
//
// Who sits where is kept as a key: "p:" and a person's ID, or "g:" and a
// guest's. Neither ever reaches a screen.

import (
	"encoding/json"
	"errors"
	"math/rand/v2"
	"strings"
	"time"
)

const (
	awayAfter   = 30         // seconds without a word, and a screen shows them as gone
	seatKept    = 120        // seconds before the one who stayed may go on without a guest
	seatLet     = 600        // and before another may have the guest's seat
	seatLeft    = 5          // where no screen of the guest's is there any more, another guest needn't wait longer
	tablesMost  = 20         // of one person's at once
	askedLasts  = 14 * 86400 // an invitation no one answered
	listedLasts = 86400      // an open seat no one took
	guestsLast  = 86400      // a table a guest sat at, once nothing happens there
	overLasts   = 3 * 86400  // a game that ended
	idleLasts   = 60 * 86400 // one both of them left lying
)

type table struct {
	Room     string    `json:"-"`
	V        int       `json:"-"`
	Seats    [2]string `json:"seats"`
	Stand    [2]bool   `json:"stand"` // the computer plays for this seat meanwhile
	Asked    string    `json:"asked"` // the person asked to the second seat, till they answer
	Listed   bool      `json:"listed"`
	Declined bool      `json:"declined,omitempty"` // who was asked said no
	Watch    bool      `json:"watch"`              // anyone here may look on
	State    string    `json:"state"`              // waiting, held (till both are ready), playing, over
	Round    int       `json:"round"`
	Ask      ask1      `json:"ask"`
	Again    [2]bool   `json:"again"`
	Moved    int64     `json:"moved"` // when something was last played, in seconds
	match
}

// ask1 is what one side asks of the other: a word of the game's own.
type ask1 struct {
	What string `json:"what"`
	By   int    `json:"by"`
}

var (
	errNoTable = errors.New("no such table")
	errStale   = errors.New("the table changed meanwhile")
)

const letters = "abcdefghjkmnpqrstuvwxyz23456789"

// roomName is one no one guesses: twenty letters and digits, from the system's own chance.
func roomName() string {
	name := make([]byte, 20)
	for at := range name {
		name[at] = letters[rand.IntN(len(letters))]
	}
	return "t-" + string(name)
}

func personKey(person string) string { return "p:" + person }
func isPerson(key string) bool       { return strings.HasPrefix(key, "p:") }
func personOf(key string) string {
	if isPerson(key) {
		return key[2:]
	}
	return ""
}

func tableOf(row []json.RawMessage) *table {
	now, data := &table{}, ""
	_ = json.Unmarshal(row[2], &data)
	_ = json.Unmarshal([]byte(data), now)
	_ = json.Unmarshal(row[0], &now.Room)
	_ = json.Unmarshal(row[1], &now.V)
	return now
}

func readTable(room string) (*table, error) {
	found, err := rows(`SELECT room, v, data FROM tables WHERE room = ?`, room)
	if err != nil {
		return nil, err
	}
	if len(found) == 0 {
		return nil, errNoTable
	}
	return tableOf(found[0]), nil
}

func newTable(now *table) error {
	now.Room, now.V = roomName(), 1
	data, _ := json.Marshal(now)
	return exec(`INSERT INTO tables (room, v, first, second, asked, listed, watch, state, brief, touched, data) VALUES (?, 1, ?, ?, ?, ?, ?, ?, 1, ?, ?)`,
		now.Room, now.Seats[0], now.Seats[1], now.Asked, yes(now.Listed), yes(now.Watch), now.State, time.Now().Unix(), string(data))
}

// keepTable saves a table and what goes with it, whole or not at all, and only
// if no one changed it since it was read: of two who press at once, one is first.
func keepTable(now *table, with ...sqlStep) error {
	data, _ := json.Marshal(now)
	steps := append([]sqlStep{sqlExec(`UPDATE tables SET v = v + 1, first = ?, second = ?, asked = ?, listed = ?, watch = ?, state = ?, brief = ?, touched = ?, data = ?
		WHERE room = ? AND v = ?`, now.Seats[0], now.Seats[1], now.Asked, yes(now.Listed), yes(now.Watch), now.State, yes(now.short()), time.Now().Unix(), string(data), now.Room, now.V).changing(1)}, with...)
	_, err := sqlBatch(steps...)
	if no, is := err.(*hostRefusal); is && no.Reason == "changes" {
		return errStale
	}
	if err == nil {
		now.V++
	}
	return err
}

func dropTable(room string) error {
	_, err := sqlBatch(sqlExec(`DELETE FROM tables WHERE room = ?`, room), sqlExec(`DELETE FROM here WHERE room = ?`, room))
	return err
}

// tidyTables lets go of the tables no one comes back to.
func tidyTables() error {
	now := time.Now().Unix()
	_, err := sqlBatch(
		sqlExec(`DELETE FROM tables WHERE touched < ? AND (
			state = 'held' AND brief = 1 OR state = 'waiting' AND (listed = 1 OR touched < ?)
			OR state = 'over' AND touched < ? OR touched < ?
			OR first LIKE 'g:%' OR second LIKE 'g:%')`, now-min(listedLasts, guestsLast), now-askedLasts, now-overLasts, now-idleLasts),
		sqlExec(`DELETE FROM here WHERE room NOT IN (SELECT room FROM tables)`))
	return err
}

func (now *table) seatOf(key string) int {
	for seat, who := range now.Seats {
		if who != "" && who == key {
			return seat
		}
	}
	return -1
}

func (now *table) guests() bool { return !isPerson(now.Seats[0]) || !isPerson(now.Seats[1]) }

// silent answers for how many seconds each seat's screen said nothing.
func (now *table) silent() [2]int64 {
	gone := [2]int64{1 << 30, 1 << 30}
	found, err := rows(`SELECT who, seen FROM here WHERE room = ? AND who IN (?, ?)`, now.Room, now.Seats[0], now.Seats[1])
	if err != nil {
		return gone
	}
	for _, row := range found {
		who, seen := "", int64(0)
		_ = json.Unmarshal(row[0], &who)
		_ = json.Unmarshal(row[1], &seen)
		if seat := now.seatOf(who); seat >= 0 {
			gone[seat] = time.Now().Unix() - seen
		}
	}
	return gone
}

// left says that a guest's screen is gone from the room, not only silent: whoever opens the link again comes as another guest.
func (now *table) left(seat int, silent int64) bool {
	who := now.Seats[seat]
	if who == "" || isPerson(who) || silent < seatLeft {
		return false
	}
	if silent > seatLet {
		return true
	}
	reached, err := roomTell(now.Room, `{"there":true}`, "", []roomSender{{Guest: strings.TrimPrefix(who, "g:")}})
	return err == nil && reached == 0
}

func isHere(room, key string) error {
	return exec(`INSERT INTO here (room, who, seen) VALUES (?, ?, ?) ON CONFLICT (room, who) DO UPDATE SET seen = excluded.seen`, room, key, time.Now().Unix())
}

// maySay lets one say a ready-made word every three seconds.
func maySay(room, key string) bool {
	now := time.Now().Unix()
	changed, err := change(`UPDATE here SET said = ? WHERE room = ? AND who = ? AND said <= ?`, now, room, key, now-3)
	return err == nil && changed == 1
}

func tablesHeld(person string) (int, error) {
	found, err := rows(`SELECT count(*) FROM tables WHERE state <> 'over' AND (first = ?1 OR second = ?1)`, personKey(person))
	if err != nil {
		return 0, err
	}
	count := 0
	_ = json.Unmarshal(found[0][0], &count)
	return count, nil
}

func yes(is bool) int { // the app's data has whole numbers, no yes and no
	if is {
		return 1
	}
	return 0
}
