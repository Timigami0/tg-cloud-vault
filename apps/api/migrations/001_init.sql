-- Telegram and R2 URLs are never stored: download URLs expire and contain the bot token.
CREATE EXTENSION IF NOT EXISTS vector;

CREATE TABLE files (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_name   text NOT NULL CHECK (char_length(file_name) BETWEEN 1 AND 255),
  mime_type   text NOT NULL,
  category    text NOT NULL CHECK (category IN ('photos', 'videos', 'zipped', 'files')),
  size_bytes  bigint NOT NULL CHECK (size_bytes > 0),
  chunk_size  integer NOT NULL CHECK (chunk_size BETWEEN 1 AND 20000000),
  chunk_count integer NOT NULL CHECK (chunk_count > 0),
  status      text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'complete')),
  created_at  timestamptz NOT NULL DEFAULT now(),
  -- Computed in the browser to skip exact duplicates. Not unique: the API decides.
  sha256      text NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  -- Soft delete only: the Telegram messages are kept.
  deleted_at  timestamptz
);

CREATE INDEX files_category_created_at_idx ON files (category, created_at DESC, id)
  WHERE deleted_at IS NULL;
CREATE INDEX files_sha256_idx ON files (sha256);

CREATE TABLE file_chunks (
  file_id             uuid NOT NULL REFERENCES files (id) ON DELETE CASCADE,
  chunk_index         integer NOT NULL CHECK (chunk_index >= 0),
  size_bytes          integer NOT NULL CHECK (size_bytes BETWEEN 1 AND 20000000),
  telegram_message_id bigint NOT NULL,
  telegram_file_id    text NOT NULL CHECK (strpos(telegram_file_id, '://') = 0),
  PRIMARY KEY (file_id, chunk_index)
);

CREATE TABLE thumbnails (
  file_id    uuid PRIMARY KEY REFERENCES files (id) ON DELETE CASCADE,
  r2_key     text NOT NULL UNIQUE CHECK (strpos(r2_key, '://') = 0),
  width      integer NOT NULL CHECK (width > 0),
  height     integer NOT NULL CHECK (height > 0),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE people (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name       text CHECK (char_length(name) <= 100),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE faces (
  id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  file_id    uuid NOT NULL REFERENCES files (id) ON DELETE CASCADE,
  person_id  uuid REFERENCES people (id) ON DELETE SET NULL,
  embedding  vector(128) NOT NULL,
  box_x      real NOT NULL,
  box_y      real NOT NULL,
  box_width  real NOT NULL,
  box_height real NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX faces_person_id_idx ON faces (person_id);
CREATE INDEX faces_file_id_idx ON faces (file_id);
