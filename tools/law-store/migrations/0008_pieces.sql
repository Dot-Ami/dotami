-- 0008_pieces.sql -- every piece of a section is a row of its own (2026-11)
--
-- Applied by contract/new_store.py, after the files before it.
--
-- WHY: `provision` holds a whole section. A place inside it ("(12)(a)(ii)") could only be
-- found by walking the markers in the flattened text, and that walk answered "found" for
-- places that are not there, with another paragraph's words. A piece is one unit the
-- official file itself marks (a subsection, a paragraph, a definition, a formula line...),
-- so a place is either a row or it is not, and asking for one that is not is refused.
--
-- `piece` is DERIVED data, like `provision` and `reference`: built from the same XML as the
-- document text, in the same transaction, and never authored by hand. Pieces belong to a
-- document VERSION, so an amendment gets its own set and the old ones read as they did.
--
-- TWO THINGS HERE, because the contract checks both when it opens a store:
--   1. `provenance` is rebuilt with 'piece' in its entity list, exactly as 0006 did (same
--      shape, so the check in CorpusContract.open() can still read it). ENTITIES gains
--      'piece' in the same change; one provenance row per document's batch of pieces,
--      ('piece', document_id).
--   2. the `piece` table. Its name must be `piece`: row_counts() counts one table per entity.
--
-- SQLite cannot ALTER a CHECK, so the provenance table is rebuilt; the copy keeps every
-- existing provenance row and its id.

PRAGMA foreign_keys=OFF;

CREATE TABLE provenance_new (
  id                 INTEGER PRIMARY KEY AUTOINCREMENT,
  entity             TEXT NOT NULL CHECK (entity IN ('document', 'quote', 'source_check',
                                                     'provision', 'reference', 'piece')),
  row_id             INTEGER NOT NULL,
  source             TEXT NOT NULL,
  source_ref         TEXT,
  source_captured_at TEXT,
  recorded_by        TEXT NOT NULL,
  recorded_at        TEXT NOT NULL,
  confidence         TEXT NOT NULL DEFAULT 'verified'
                       CHECK (confidence IN ('verified', 'inferred', 'guess')),
  note               TEXT
);

INSERT INTO provenance_new (id, entity, row_id, source, source_ref, source_captured_at,
                            recorded_by, recorded_at, confidence, note)
  SELECT id, entity, row_id, source, source_ref, source_captured_at,
         recorded_by, recorded_at, confidence, note
  FROM provenance;

DROP TABLE provenance;
ALTER TABLE provenance_new RENAME TO provenance;

CREATE INDEX idx_prov_row ON provenance(entity, row_id);

PRAGMA foreign_keys=ON;

-- ---------------------------------------------------------------------------
-- piece -- one unit of one section of one document version.
--
-- The pieces of a document form a tree in document order. `ordinal` is the piece's place in
-- that order (per DOCUMENT, not per section) and `last_ordinal` is the ordinal of the last
-- piece under it, so a piece and everything below it is exactly the rows
--   WHERE document_id = ? AND ordinal BETWEEN <ordinal> AND <last_ordinal>
-- The contract refuses a batch where that does not hold, because a wrong number here would
-- hand back another piece's words without any error.
-- ---------------------------------------------------------------------------
CREATE TABLE piece (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  document_id   INTEGER NOT NULL REFERENCES document(id),
  provision_id  INTEGER NOT NULL REFERENCES provision(id),  -- the section row it sits in
  path          TEXT    NOT NULL,        -- the place inside the section; '' is the section itself
  parent_id     INTEGER REFERENCES piece(id),               -- NULL for the section's own piece
  ordinal       INTEGER NOT NULL,
  last_ordinal  INTEGER NOT NULL,
  level         INTEGER NOT NULL,        -- depth in the tree; 0 is the section
  kind          TEXT    NOT NULL,        -- 'subsection', 'paragraph', 'definition', ...
  label         TEXT    NOT NULL DEFAULT '',   -- the printed label, e.g. '(12)'
  term          TEXT,                    -- the defined word, for a definition or a formula letter
  heading       TEXT,                    -- the piece's own marginal note
  own_text      TEXT    NOT NULL,        -- its own words: no label, none of its children's words
  -- NOT inherited. Set only where the official file marks the date on the unit itself
  -- (`last_amended` on section pieces only).
  inforce_start TEXT,
  last_amended  TEXT,
  repealed      INTEGER NOT NULL DEFAULT 0 CHECK (repealed IN (0, 1)),
  xml_id        TEXT,                    -- the file's own id (lims:id); NULL for rows the builder makes
  created_at    TEXT    NOT NULL
);

CREATE UNIQUE INDEX idx_piece_path   ON piece(provision_id, path);
CREATE UNIQUE INDEX idx_piece_order  ON piece(document_id, ordinal);
CREATE INDEX        idx_piece_parent ON piece(parent_id);
