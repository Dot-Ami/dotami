-- 0009_page_date.sql -- the date the Act's own page prints, kept apart from the file's (2026-12)
--
-- Applied by contract/new_store.py, after the files before it.
--
-- WHY: `currency_iso` is the date inside the XML file (`lims:current-date`). The Act's own page
-- on laws-lois.justice.gc.ca prints its own "current to" line, and the two can be months
-- apart: on 2026-11-17 the Canada Business Corporations Act's file said 2026-03-31 while its
-- page said 2026-10-29. The page's date is the one a citation should carry; the file's is kept
-- beside it, unchanged, so neither date is ever invented from the other.
--
-- `page_date` is written by contract/build.py, which reads the page before and after it reads
-- the file and refuses the source when the two reads differ or the file's date is later.
-- NULL means no page was read for this row (a document stored by ingest_xml.py on its own, or
-- by an older tool), never "same as the file".

ALTER TABLE document ADD COLUMN page_date TEXT;
