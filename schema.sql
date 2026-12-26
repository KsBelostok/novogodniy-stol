CREATE TABLE participants (token TEXT PRIMARY KEY, nickname TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE items (id TEXT PRIMARY KEY, name TEXT NOT NULL, norm TEXT NOT NULL UNIQUE, category TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE votes (participant TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY(participant,item));
--> statement-breakpoint
CREATE INDEX votes_item ON votes(item);
CREATE TABLE party_votes (participant TEXT NOT NULL, item TEXT NOT NULL, PRIMARY KEY(participant,item));
--> statement-breakpoint
CREATE INDEX party_votes_item ON party_votes(item);
