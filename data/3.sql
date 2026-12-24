-- Where each game against the computer stands: every save leaves a mark, and a
-- screen that was cut off says after which one it played on. Whoever only
-- looked at a game left none.
CREATE TABLE went (
  person TEXT NOT NULL,
  slot TEXT NOT NULL,
  n INTEGER NOT NULL,
  mark TEXT NOT NULL,
  under TEXT NOT NULL DEFAULT '',
  PRIMARY KEY (person, slot)
);
-- Games lost to people, beside those won.
ALTER TABLE players ADD COLUMN lost INTEGER NOT NULL DEFAULT 0;
UPDATE players SET lost = max(0, games - wins - coalesce((SELECT sum(drawn) FROM tally WHERE tally.person = players.person AND foe = 7), 0));
ALTER TABLE weeks ADD COLUMN lost INTEGER NOT NULL DEFAULT 0;
UPDATE weeks SET lost = coalesce((SELECT sum(min(3, CASE WHEN one = weeks.person THEN two_won ELSE one_won END)) FROM pairs WHERE pairs.week = weeks.week AND (one = weeks.person OR two = weeks.person)), 0);
CREATE INDEX solved_person ON solved (person, day);
