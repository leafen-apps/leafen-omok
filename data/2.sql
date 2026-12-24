-- The computer plays as seven now, three steps each, where it was three: Bori
-- keeps 0 to 2, Sol goes from 3 to 5 to 9 to 11, Haneul from 6 to 8 to 18 to 20.
UPDATE players SET step = step + CASE WHEN step >= 6 THEN 12 WHEN step >= 3 THEN 6 ELSE 0 END;
UPDATE players SET top = top + CASE WHEN top >= 7 THEN 12 WHEN top >= 4 THEN 6 ELSE 0 END;
UPDATE finished SET step = step + CASE WHEN step >= 6 THEN 12 WHEN step >= 3 THEN 6 ELSE 0 END;
UPDATE solo SET game = json_set(game, '$.ladder', 2, '$.step', json_extract(game, '$.step') + CASE WHEN json_extract(game, '$.step') >= 6 THEN 12 WHEN json_extract(game, '$.step') >= 3 THEN 6 ELSE 0 END);
ALTER TABLE players ADD COLUMN streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE players ADD COLUMN climb TEXT NOT NULL DEFAULT '';
ALTER TABLE players ADD COLUMN climbed INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tables ADD COLUMN watch INTEGER NOT NULL DEFAULT 0;
CREATE INDEX tables_watch ON tables (watch, state);
CREATE TABLE done (
  person TEXT NOT NULL,
  kind TEXT NOT NULL,
  number INTEGER NOT NULL,
  PRIMARY KEY (person, kind, number)
);
CREATE TABLE tally (
  person TEXT NOT NULL,
  foe INTEGER NOT NULL,
  color INTEGER NOT NULL,
  renju INTEGER NOT NULL,
  won INTEGER NOT NULL DEFAULT 0,
  lost INTEGER NOT NULL DEFAULT 0,
  drawn INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (person, foe, color, renju)
);
INSERT INTO tally (person, foe, color, renju, won, lost, drawn)
  SELECT person, CASE WHEN step >= 0 THEN step / 3 ELSE 7 END AS foe, color, renju, sum(result = 'won'), sum(result = 'lost'), sum(result = 'draw')
  FROM finished GROUP BY person, foe, color, renju;
