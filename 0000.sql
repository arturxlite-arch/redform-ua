CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT NOT NULL,role TEXT DEFAULT 'client');
--> statement-breakpoint
CREATE UNIQUE INDEX owner ON users(role) WHERE role='admin';
--> statement-breakpoint
CREATE TABLE messages(id INTEGER PRIMARY KEY,room TEXT,author TEXT,body TEXT,created INTEGER);
