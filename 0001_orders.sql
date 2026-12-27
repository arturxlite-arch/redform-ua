CREATE TABLE orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  client TEXT NOT NULL REFERENCES users(id),
  nonce TEXT NOT NULL,
  service INTEGER NOT NULL,
  price INTEGER NOT NULL,
  title TEXT NOT NULL,
  brief TEXT NOT NULL,
  contact TEXT NOT NULL,
  deadline TEXT NOT NULL,
  status INTEGER NOT NULL DEFAULT 0,
  history TEXT NOT NULL,
  created INTEGER NOT NULL,
  updated INTEGER NOT NULL,
  UNIQUE(client,nonce)
);
--> statement-breakpoint
CREATE INDEX orders_client ON orders(client,created);
--> statement-breakpoint
CREATE INDEX messages_room ON messages(room,id);
