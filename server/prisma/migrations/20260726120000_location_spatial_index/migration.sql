-- Search is now proximity-ordered: every located search runs ST_DWithin +
-- ST_Distance against Location.coordinates. Without a spatial index that is a
-- sequential scan over every location on each search. GiST is the standard
-- index type for geography columns and serves both the radius filter and the
-- nearest-first ordering. Additive and idempotent.

CREATE INDEX IF NOT EXISTS "Location_coordinates_gist_idx"
    ON "Location" USING GIST ("coordinates");
