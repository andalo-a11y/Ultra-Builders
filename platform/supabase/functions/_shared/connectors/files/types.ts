// Provider-neutral file metadata (Dropbox, Google Drive, OneDrive). Contents are never part of this record.
export interface FileMeta {
  id: string; name: string; path: string;          // path as shown to people ("/Jobs/225 N Willow/…")
  kind: "file" | "folder" | "deleted";
  sizeBytes: number | null; modifiedAt: string | null; contentHash: string | null; rev: string | null;
  takenAt?: string | null;                          // photo capture time if the provider gives it
}
export interface FilesSource { list(folderId: string, cursor?: string | null): Promise<{ entries: FileMeta[]; cursor: string; hasMore: boolean; reset?: boolean }> }
