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
  members: GroupMember[];
  pending_invitations: InvitationItem[];
}

export type SplitType = "EQUAL" | "WEIGHT" | "EXACT" | "PERCENTAGE";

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
}