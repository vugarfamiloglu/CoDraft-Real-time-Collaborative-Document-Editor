export type Role = 'owner' | 'editor' | 'commenter' | 'viewer';

export interface User {
  id: string;
  email: string;
  full_name: string;
  role: string;
  color: string;
  created_at: string;
}

export interface DocumentSummary {
  id: string;
  title: string;
  owner_id: string;
  is_archived: boolean;
  created_at: string;
  updated_at: string;
  my_role: Role;
}

export interface DocumentMember {
  id: string;
  email: string;
  full_name: string;
  color: string;
  role: Role;
}

export interface CommentReply {
  id: string;
  content: string;
  created_at: string;
  author: { id: string; full_name: string; color: string };
}

export interface Comment {
  id: string;
  document_id: string;
  author: { id: string; full_name: string; email: string; color: string };
  anchor_from: string;
  anchor_to: string;
  selected_text: string;
  content: string;
  resolved: boolean;
  created_at: string;
  resolved_at: string | null;
  replies: CommentReply[];
}

export interface Version {
  id: string;
  document_id: string;
  kind: 'auto' | 'manual';
  label: string;
  created_by: string | null;
  byte_size: number;
  created_at: string;
  author_name: string | null;
  author_color: string | null;
}
