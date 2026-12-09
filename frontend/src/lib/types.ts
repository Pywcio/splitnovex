export interface FriendUser {
  id: string;
  email: string;
  name: string;
}

export interface FriendRequestItem {
  id: string;
  user: FriendUser;
  created_at: string;
}

export interface FriendsOverview {
  friends: FriendUser[];
  incoming_requests: FriendRequestItem[];
  outgoing_requests: FriendRequestItem[];
}

export type GroupRole = "ADMIN" | "MEMBER";

export interface GroupListItem {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  member_count: number;
  my_role: GroupRole;
  created_at: string;
  pending_requests_count: number;
}

export interface GroupMember {
  user: FriendUser;
  role: GroupRole;
  joined_at: string;
}

export interface InvitationItem {
  id: string;
  token: string;
  email: string;
  type: "FRIEND" | "GROUP";
  status: "PENDING" | "ACCEPTED" | "DECLINED" | "EXPIRED";
  group_id: string | null;
  group_name: string | null;
  inviter_name: string;
  inviter_email: string;
  invite_url: string;
  expires_at: string;
  created_at: string;
}

export interface GroupDetail {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  created_at: string;
  only_admin_can_invite: boolean;
  only_admin_can_edit_expenses: boolean;
  my_role: GroupRole;
  pending_requests_count: number;
  members: GroupMember[];
  pending_invitations: InvitationItem[];
}

export type SplitType = "EQUAL" | "WEIGHT" | "EXACT" | "PERCENTAGE";

export type RequestType =
  | "EXPENSE_CREATE"
  | "EXPENSE_UPDATE"
  | "EXPENSE_DELETE"
  | "SETTLEMENT_CREATE"
  | "SETTLEMENT_DELETE"
  | "MEMBER_ADD"
  | "MEMBER_INVITE";

export type RequestStatus = "PENDING" | "APPROVED" | "REJECTED" | "CANCELLED";

/** Stan wydatku przed/po zmianie (backend: services/group_requests.py) */
export interface ExpenseSnapshot {
  title: string;
  amount: number;
  split_type: SplitType;
  paid_by_id: string;
  paid_by_name: string | null;
  expense_date: string | null;
  shares: {
    user_id: string;
    name: string | null;
    weight: number;
    owed_amount: number | null;
  }[];
  /** false = podział się nie sumuje (prośby nie da się wykonać) */
  valid?: boolean;
}

/** Prośba członka o akceptację admina (patrz backend: app/api/v1/requests.py) */
export interface GroupRequestItem {
  id: string;
  type: RequestType;
  status: RequestStatus;
  requester: FriendUser;
  target_id: string | null;
  payload: Record<string, unknown> | null;
  details: {
    missing?: boolean;
    title?: string;
    amount?: number;
    old_title?: string;
    old_amount?: number;
    paid_by_name?: string;
    participants?: number;
    from_name?: string;
    to_name?: string;
    name?: string;
    email?: string;
    /** Stan przed zmianą (dla oczekującej: bieżący; dla rozpatrzonej: z chwili decyzji) */
    before?: ExpenseSnapshot | null;
    /** Stan po zmianie (nowy lub edytowany wydatek) */
    after?: ExpenseSnapshot;
    /** Wydatek zmienił się od chwili wysłania prośby */
    changed_since_request?: boolean;
  };
  created_at: string;
  resolved_at: string | null;
  resolved_by: FriendUser | null;
}

export interface ExpenseShareItem {
  user: FriendUser;
  weight: number;
  owed_amount: number;
}

export interface ExpenseItem {
  id: string;
  group_id: string;
  title: string;
  amount: number;
  split_type: SplitType;
  paid_by: FriendUser;
  expense_date: string;
  created_at: string;
  shares: ExpenseShareItem[];
  /** Dane do zwrotu podane przez płacącego: 26 cyfr rachunku (kod QR) i/lub 9 cyfr telefonu BLIK */
  refund_account?: string | null;
  refund_blik_phone?: string | null;
}

export interface UserBalanceItem {
  user: FriendUser;
  paid_total: number;
  owed_total: number;
  net_balance: number;
}

export interface SuggestedTransfer {
  from_user: FriendUser;
  to_user: FriendUser;
  amount: number;
}

export interface SettlementItem {
  id: string;
  from_user: FriendUser;
  to_user: FriendUser;
  amount: number;
  created_at: string;
}

export interface GroupBalances {
  currency: string;
  total_expenses: number;
  balances: UserBalanceItem[];
  transfers: SuggestedTransfer[];
  settlements: SettlementItem[];
  /** Otwarte prośby o dane do zwrotu z moim udziałem (proszony jeszcze ich nie podał) */
  refund_requests?: RefundRequestItem[];
}

export interface RefundRequestItem {
  requester: FriendUser;
  recipient: FriendUser;
  wants_qr: boolean;
  wants_blik: boolean;
  created_at: string;
}

/* ---------- Panel głównego admina (backend: app/api/v1/admin.py) ---------- */

export interface AdminUserItem {
  id: string;
  email: string;
  name: string;
  locale: string;
  is_email_verified: boolean;
  is_blocked: boolean;
  must_change_password: boolean;
  is_superadmin: boolean;
  is_deleted?: boolean;
  terms_accepted_at?: string | null;
  terms_version?: string | null;
  created_at: string;
  groups_count: number;
}

export interface AdminUserList {
  total: number;
  items: AdminUserItem[];
}

export interface AdminLoginEvent {
  event: string;
  ip: string | null;
  user_agent: string | null;
  created_at: string;
}

export interface AdminUserDetail extends AdminUserItem {
  /** Ostatnie logowania (najnowsze pierwsze), przechowywane 90 dni */
  login_events?: AdminLoginEvent[];
  groups: {
    id: string;
    name: string;
    currency: string;
    role: GroupRole;
    members_count: number;
    balance: number;
  }[];
}

export interface AdminGroupDetail {
  id: string;
  name: string;
  description: string | null;
  currency: string;
  created_at: string;
  expenses_count: number;
  only_admin_can_invite: boolean;
  only_admin_can_edit_expenses: boolean;
  members: {
    id: string;
    email: string;
    name: string;
    role: GroupRole;
    balance: number;
    is_blocked: boolean;
    joined_at: string;
  }[];
}
