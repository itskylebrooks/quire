
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  
  "graphql_public": {
          Tables: {
            [_ in never]: never
          }
          Views: {
            [_ in never]: never
          }
          Functions: {
            "graphql":
{ Args: { "extensions"?: Json,"operationName"?: string,"query"?: string,"variables"?: Json }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        },"public": {
          Tables: {
            "account_settings": {
                  Row: {
                    "activity_emailed_at": string | null,"activity_emailed_before": string | null,"activity_retry_at": string | null,"digest_following": boolean,"digest_next_at": string | null,"digest_trending": boolean,"email_activity": boolean,"email_mentions": boolean,"email_messages": boolean,"email_new_posts": boolean,"locale": string | null,"mentions_from": string,"messages_emailed_at": string | null,"show_recommendations": boolean,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "activity_emailed_at"?: string | null,"activity_emailed_before"?: string | null,"activity_retry_at"?: string | null,"digest_following"?: boolean,"digest_next_at"?: string | null,"digest_trending"?: boolean,"email_activity"?: boolean,"email_mentions"?: boolean,"email_messages"?: boolean,"email_new_posts"?: boolean,"locale"?: string | null,"mentions_from"?: string,"messages_emailed_at"?: string | null,"show_recommendations"?: boolean,"user_id": string
                  }
                  Update: {
                    "activity_emailed_at"?: string | null,"activity_emailed_before"?: string | null,"activity_retry_at"?: string | null,"digest_following"?: boolean,"digest_next_at"?: string | null,"digest_trending"?: boolean,"email_activity"?: boolean,"email_mentions"?: boolean,"email_messages"?: boolean,"email_new_posts"?: boolean,"locale"?: string | null,"mentions_from"?: string,"messages_emailed_at"?: string | null,"show_recommendations"?: boolean,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "account_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "account_settings_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"blocked_sites": {
                  Row: {
                    "added_by": string | null,"created_at": string,"domain": string,"note": string
                  }
                  ComputedFields: never
                  Insert: {
                    "added_by"?: string | null,"created_at"?: string,"domain": string,"note"?: string
                  }
                  Update: {
                    "added_by"?: string | null,"created_at"?: string,"domain"?: string,"note"?: string
                  }
                  Relationships: [
                    
                  ]
                },"auto_flags": {
                  Row: {
                    "check_name": string,"created_at": string,"id": number,"status": string,"target_id": string,"target_type": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "check_name": string,"created_at"?: string,"id"?: never,"status"?: string,"target_id": string,"target_type": string,"url": string
                  }
                  Update: {
                    "check_name"?: string,"created_at"?: string,"id"?: never,"status"?: string,"target_id"?: string,"target_type"?: string,"url"?: string
                  }
                  Relationships: [
                    
                  ]
                },"blocks": {
                  Row: {
                    "blocked_id": string,"blocker_id": string,"created_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "blocked_id": string,"blocker_id": string,"created_at"?: string
                  }
                  Update: {
                    "blocked_id"?: string,"blocker_id"?: string,"created_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocked_id_fkey"
      columns: ["blocked_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "blocks_blocker_id_fkey"
      columns: ["blocker_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comment_likes": {
                  Row: {
                    "comment_id": number,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_id": number,"user_id": string
                  }
                  Update: {
                    "comment_id"?: number,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comment_likes_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comment_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comment_likes_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comment_mentions": {
                  Row: {
                    "comment_id": number,"handle": string,"profile_id": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "comment_id": number,"handle": string,"profile_id"?: string | null
                  }
                  Update: {
                    "comment_id"?: number,"handle"?: string,"profile_id"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "comment_mentions_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comment_mentions_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comment_mentions_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"comments": {
                  Row: {
                    "author_id": string | null,"body": string,"created_at": string,"deleted_at": string | null,"id": number,"moderation": string,"parent_id": number | null,"post_id": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id"?: string | null,"body": string,"created_at"?: string,"deleted_at"?: string | null,"id"?: never,"moderation"?: string,"parent_id"?: number | null,"post_id": string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string | null,"body"?: string,"created_at"?: string,"deleted_at"?: string | null,"id"?: never,"moderation"?: string,"parent_id"?: number | null,"post_id"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_parent_id_fkey"
      columns: ["parent_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "comments_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"conversation_reads": {
                  Row: {
                    "conversation_id": string,"read_at": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "conversation_id": string,"read_at"?: string,"user_id": string
                  }
                  Update: {
                    "conversation_id"?: string,"read_at"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversation_reads_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversation_reads_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"conversations": {
                  Row: {
                    "created_at": string,"id": string,"last_message_at": string,"user_a": string,"user_b": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"id"?: string,"last_message_at"?: string,"user_a": string,"user_b": string
                  }
                  Update: {
                    "created_at"?: string,"id"?: string,"last_message_at"?: string,"user_a"?: string,"user_b"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "conversations_user_a_fkey"
      columns: ["user_a"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_a_fkey"
      columns: ["user_a"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_b_fkey"
      columns: ["user_b"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "conversations_user_b_fkey"
      columns: ["user_b"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"email_budget": {
                  Row: {
                    "day": string,"sent": number
                  }
                  ComputedFields: never
                  Insert: {
                    "day": string,"sent"?: number
                  }
                  Update: {
                    "day"?: string,"sent"?: number
                  }
                  Relationships: [
                    
                  ]
                },"follows": {
                  Row: {
                    "created_at": string,"followee_id": string,"follower_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"followee_id": string,"follower_id": string
                  }
                  Update: {
                    "created_at"?: string,"followee_id"?: string,"follower_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "follows_followee_id_fkey"
      columns: ["followee_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_followee_id_fkey"
      columns: ["followee_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_follower_id_fkey"
      columns: ["follower_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "follows_follower_id_fkey"
      columns: ["follower_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"friend_requests": {
                  Row: {
                    "created_at": string,"from_id": string,"to_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"from_id": string,"to_id": string
                  }
                  Update: {
                    "created_at"?: string,"from_id"?: string,"to_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friend_requests_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_requests_from_id_fkey"
      columns: ["from_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_requests_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friend_requests_to_id_fkey"
      columns: ["to_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"friends": {
                  Row: {
                    "created_at": string,"friend_id": string,"owner_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"friend_id": string,"owner_id": string
                  }
                  Update: {
                    "created_at"?: string,"friend_id"?: string,"owner_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "friends_friend_id_fkey"
      columns: ["friend_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friends_friend_id_fkey"
      columns: ["friend_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friends_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "friends_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"handle_history": {
                  Row: {
                    "changed_at": string,"handle": string,"profile_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "changed_at"?: string,"handle": string,"profile_id": string
                  }
                  Update: {
                    "changed_at"?: string,"handle"?: string,"profile_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "handle_history_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "handle_history_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"invite_links": {
                  Row: {
                    "created_at": string,"expires_at": string,"profile_id": string,"token_enc": string,"token_hash": string,"uses": number
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"expires_at": string,"profile_id": string,"token_enc": string,"token_hash": string,"uses"?: number
                  }
                  Update: {
                    "created_at"?: string,"expires_at"?: string,"profile_id"?: string,"token_enc"?: string,"token_hash"?: string,"uses"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "invite_links_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "invite_links_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"link_verdicts": {
                  Row: {
                    "checked_at": string,"expires_at": string,"threat": string,"url": string
                  }
                  ComputedFields: never
                  Insert: {
                    "checked_at"?: string,"expires_at": string,"threat"?: string,"url": string
                  }
                  Update: {
                    "checked_at"?: string,"expires_at"?: string,"threat"?: string,"url"?: string
                  }
                  Relationships: [
                    
                  ]
                },"link_check_usage": {
                  Row: {
                    "calls": number,"month": string
                  }
                  ComputedFields: never
                  Insert: {
                    "calls"?: number,"month": string
                  }
                  Update: {
                    "calls"?: number,"month"?: string
                  }
                  Relationships: [
                    
                  ]
                },"messages": {
                  Row: {
                    "body": string,"conversation_id": string,"created_at": string,"id": number,"moderation": string,"reply_to": number | null,"sender_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "body": string,"conversation_id": string,"created_at"?: string,"id"?: never,"moderation"?: string,"reply_to"?: number | null,"sender_id": string
                  }
                  Update: {
                    "body"?: string,"conversation_id"?: string,"created_at"?: string,"id"?: never,"moderation"?: string,"reply_to"?: number | null,"sender_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "messages_conversation_id_fkey"
      columns: ["conversation_id"]
isOneToOne: false
      referencedRelation: "conversations"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_reply_to_fkey"
      columns: ["reply_to"]
isOneToOne: false
      referencedRelation: "messages"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "messages_sender_id_fkey"
      columns: ["sender_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"moderation_actions": {
                  Row: {
                    "action": string,"created_at": string,"id": number,"moderator_handle": string | null,"moderator_id": string | null,"reason": string,"rule": string,"snapshot": Json | null,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "action": string,"created_at"?: string,"id"?: never,"moderator_handle"?: string | null,"moderator_id"?: string | null,"reason"?: string,"rule"?: string,"snapshot"?: Json | null,"target_id": string,"target_type": string
                  }
                  Update: {
                    "action"?: string,"created_at"?: string,"id"?: never,"moderator_handle"?: string | null,"moderator_id"?: string | null,"reason"?: string,"rule"?: string,"snapshot"?: Json | null,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "moderation_actions_moderator_id_fkey"
      columns: ["moderator_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "moderation_actions_moderator_id_fkey"
      columns: ["moderator_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"moderators": {
                  Row: {
                    "created_at": string,"role": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"role"?: string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"role"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "moderators_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "moderators_user_id_fkey"
      columns: ["user_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"notifications": {
                  Row: {
                    "actor_id": string,"comment_id": number | null,"created_at": string,"data": NonNullable<Json>,"emoji": string | null,"id": number,"kind": string,"post_id": string | null,"pushed_at": string | null,"read_at": string | null,"recipient_id": string,"visible_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "actor_id": string,"comment_id"?: number | null,"created_at"?: string,"data"?: NonNullable<Json>,"emoji"?: string | null,"id"?: never,"kind": string,"post_id"?: string | null,"pushed_at"?: string | null,"read_at"?: string | null,"recipient_id": string,"visible_at"?: string
                  }
                  Update: {
                    "actor_id"?: string,"comment_id"?: number | null,"created_at"?: string,"data"?: NonNullable<Json>,"emoji"?: string | null,"id"?: never,"kind"?: string,"post_id"?: string | null,"pushed_at"?: string | null,"read_at"?: string | null,"recipient_id"?: string,"visible_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_actor_id_fkey"
      columns: ["actor_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "notifications_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "notifications_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_drafts": {
                  Row: {
                    "author_id": string,"content": NonNullable<Json>,"post_id": string,"title": string,"updated_at": string
                  }
                  ComputedFields: never
                  Insert: {
                    "author_id": string,"content": NonNullable<Json>,"post_id": string,"title"?: string,"updated_at"?: string
                  }
                  Update: {
                    "author_id"?: string,"content"?: NonNullable<Json>,"post_id"?: string,"title"?: string,"updated_at"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_drafts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_drafts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_drafts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_drafts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "post_drafts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_drafts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_drafts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: true
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"post_email_queue": {
                  Row: {
                    "attempts": number,"delivered": boolean,"id": number,"post_id": string,"recipient_id": string,"send_after": string,"sent_at": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "attempts"?: number,"delivered"?: boolean,"id"?: never,"post_id": string,"recipient_id": string,"send_after": string,"sent_at"?: string | null
                  }
                  Update: {
                    "attempts"?: number,"delivered"?: boolean,"id"?: never,"post_id"?: string,"recipient_id"?: string,"send_after"?: string,"sent_at"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_email_queue_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_email_queue_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "post_email_queue_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_email_queue_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_email_queue_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_email_queue_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_email_queue_recipient_id_fkey"
      columns: ["recipient_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_sections": {
                  Row: {
                    "post_id": string,"section_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "post_id": string,"section_id": string
                  }
                  Update: {
                    "post_id"?: string,"section_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_sections_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_sections_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "post_sections_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_sections_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_sections_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_sections_section_id_fkey"
      columns: ["section_id"]
isOneToOne: false
      referencedRelation: "sections"
      referencedColumns: ["id"]
    }
                  ]
                },"post_topics": {
                  Row: {
                    "post_id": string,"topic": string
                  }
                  ComputedFields: never
                  Insert: {
                    "post_id": string,"topic": string
                  }
                  Update: {
                    "post_id"?: string,"topic"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_topics_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_topics_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "post_topics_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_topics_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_topics_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_topics_topic_fkey"
      columns: ["topic"]
isOneToOne: false
      referencedRelation: "topic_stats"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "post_topics_topic_fkey"
      columns: ["topic"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["slug"]
    }
                  ]
                },"post_view_events": {
                  Row: {
                    "post_id": string,"read": boolean,"source": string,"viewed_on": string,"viewer": string
                  }
                  ComputedFields: never
                  Insert: {
                    "post_id": string,"read"?: boolean,"source"?: string,"viewed_on"?: string,"viewer": string
                  }
                  Update: {
                    "post_id"?: string,"read"?: boolean,"source"?: string,"viewed_on"?: string,"viewer"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "post_view_events_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_view_events_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "post_view_events_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_view_events_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "post_view_events_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"posts": {
                  Row: {
                    "announced_at": string | null,"audience": string,"author_id": string,"comments_enabled": boolean,"content": NonNullable<Json>,"created_at": string,"edited_at": string | null,"excerpt": string,"format": string,"id": string,"imported_from": string | null,"is_blank": boolean | null,"moderation": string,"moderation_reason": string,"moderation_rule": string,"pin_color": string | null,"pinned": boolean,"pinned_at": string | null,"preview_description": string | null,"preview_image_url": string | null,"published_at": string | null,"ranked": boolean,"reactions_enabled": boolean,"read_count": number,"scheduled_at": string | null,"search_vector": unknown,"slug": string,"social_description": string | null,"social_image_url": string | null,"social_title": string | null,"status": string,"title": string,"updated_at": string,"view_count": number,"word_count": number,"moderator_may_open": boolean | null,"post_is_listed": boolean | null,"post_is_live": boolean | null,"post_visible_to_me": boolean | null
                  }
                  ComputedFields: "moderator_may_open" | "post_is_listed" | "post_is_live" | "post_visible_to_me"
                  Insert: {
                    "announced_at"?: string | null,"audience"?: string,"author_id": string,"comments_enabled"?: boolean,"content"?: NonNullable<Json>,"created_at"?: string,"edited_at"?: string | null,"excerpt"?: string,"format"?: string,"id"?: string,"imported_from"?: string | null,"is_blank"?: never,"moderation"?: string,"moderation_reason"?: string,"moderation_rule"?: string,"pin_color"?: string | null,"pinned"?: boolean,"pinned_at"?: string | null,"preview_description"?: string | null,"preview_image_url"?: string | null,"published_at"?: string | null,"ranked"?: boolean,"reactions_enabled"?: boolean,"read_count"?: number,"scheduled_at"?: string | null,"search_vector"?: unknown,"slug": string,"social_description"?: string | null,"social_image_url"?: string | null,"social_title"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"view_count"?: number,"word_count"?: number
                  }
                  Update: {
                    "announced_at"?: string | null,"audience"?: string,"author_id"?: string,"comments_enabled"?: boolean,"content"?: NonNullable<Json>,"created_at"?: string,"edited_at"?: string | null,"excerpt"?: string,"format"?: string,"id"?: string,"imported_from"?: string | null,"is_blank"?: never,"moderation"?: string,"moderation_reason"?: string,"moderation_rule"?: string,"pin_color"?: string | null,"pinned"?: boolean,"pinned_at"?: string | null,"preview_description"?: string | null,"preview_image_url"?: string | null,"published_at"?: string | null,"ranked"?: boolean,"reactions_enabled"?: boolean,"read_count"?: number,"scheduled_at"?: string | null,"search_vector"?: unknown,"slug"?: string,"social_description"?: string | null,"social_image_url"?: string | null,"social_title"?: string | null,"status"?: string,"title"?: string,"updated_at"?: string,"view_count"?: number,"word_count"?: number
                  }
                  Relationships: [
                    {
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"profiles": {
                  Row: {
                    "age_confirmed_at": string | null,"avatar_url": string | null,"bio": string,"created_at": string,"display_name": string,"handle": string,"id": string,"invited_by": string | null,"links": (string)[],"notify_new_posts": boolean,"official": boolean,"push_kinds": (string)[],"searchable": boolean,"show_author": boolean,"show_follows": boolean,"show_sections": boolean,"terms_accepted_at": string | null,"terms_version": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "age_confirmed_at"?: string | null,"avatar_url"?: string | null,"bio"?: string,"created_at"?: string,"display_name"?: string,"handle": string,"id": string,"invited_by"?: string | null,"links"?: (string)[],"notify_new_posts"?: boolean,"official"?: boolean,"push_kinds"?: (string)[],"searchable"?: boolean,"show_author"?: boolean,"show_follows"?: boolean,"show_sections"?: boolean,"terms_accepted_at"?: string | null,"terms_version"?: string | null
                  }
                  Update: {
                    "age_confirmed_at"?: string | null,"avatar_url"?: string | null,"bio"?: string,"created_at"?: string,"display_name"?: string,"handle"?: string,"id"?: string,"invited_by"?: string | null,"links"?: (string)[],"notify_new_posts"?: boolean,"official"?: boolean,"push_kinds"?: (string)[],"searchable"?: boolean,"show_author"?: boolean,"show_follows"?: boolean,"show_sections"?: boolean,"terms_accepted_at"?: string | null,"terms_version"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "profiles_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "profiles_invited_by_fkey"
      columns: ["invited_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"push_subscriptions": {
                  Row: {
                    "auth": string,"created_at": string,"endpoint": string,"id": number,"last_used_at": string | null,"p256dh": string,"user_agent": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "auth": string,"created_at"?: string,"endpoint": string,"id"?: never,"last_used_at"?: string | null,"p256dh": string,"user_agent"?: string,"user_id": string
                  }
                  Update: {
                    "auth"?: string,"created_at"?: string,"endpoint"?: string,"id"?: never,"last_used_at"?: string | null,"p256dh"?: string,"user_agent"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "push_subscriptions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reactions": {
                  Row: {
                    "created_at": string,"emoji": string,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"emoji": string,"post_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"emoji"?: string,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reports": {
                  Row: {
                    "created_at": string,"details": string,"good_faith": boolean,"id": number,"reason": string,"reporter_id": string,"status": string,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"details"?: string,"good_faith"?: boolean,"id"?: never,"reason": string,"reporter_id": string,"status"?: string,"target_id": string,"target_type": string
                  }
                  Update: {
                    "created_at"?: string,"details"?: string,"good_faith"?: boolean,"id"?: never,"reason"?: string,"reporter_id"?: string,"status"?: string,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reports_reporter_id_fkey"
      columns: ["reporter_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"reposts": {
                  Row: {
                    "comment": string,"created_at": string,"id": number,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "comment"?: string,"created_at"?: string,"id"?: never,"post_id": string,"user_id": string
                  }
                  Update: {
                    "comment"?: string,"created_at"?: string,"id"?: never,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"retired_handles": {
                  Row: {
                    "handle": string,"until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "handle": string,"until"?: string | null
                  }
                  Update: {
                    "handle"?: string,"until"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"saved_posts": {
                  Row: {
                    "created_at": string,"post_id": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"post_id": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"post_id"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "saved_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "saved_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_posts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_posts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "saved_posts_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"screening_queue": {
                  Row: {
                    "queued_at": string,"target_id": string,"target_type": string
                  }
                  ComputedFields: never
                  Insert: {
                    "queued_at"?: string,"target_id": string,"target_type": string
                  }
                  Update: {
                    "queued_at"?: string,"target_id"?: string,"target_type"?: string
                  }
                  Relationships: [
                    
                  ]
                },"sections": {
                  Row: {
                    "audience": string,"id": string,"owner_id": string,"position": number,"slug": string,"title": string,"section_visible": boolean | null
                  }
                  ComputedFields: "section_visible"
                  Insert: {
                    "audience"?: string,"id"?: string,"owner_id": string,"position"?: number,"slug": string,"title": string
                  }
                  Update: {
                    "audience"?: string,"id"?: string,"owner_id"?: string,"position"?: number,"slug"?: string,"title"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "sections_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "sections_owner_id_fkey"
      columns: ["owner_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"suspended_signups": {
                  Row: {
                    "created_at": string,"email_hash": string,"until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"email_hash": string,"until"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"email_hash"?: string,"until"?: string | null
                  }
                  Relationships: [
                    
                  ]
                },"suspensions": {
                  Row: {
                    "created_at": string,"created_by": string | null,"profile_id": string,"reason": string,"rule": string,"until": string | null
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"created_by"?: string | null,"profile_id": string,"reason"?: string,"rule"?: string,"until"?: string | null
                  }
                  Update: {
                    "created_at"?: string,"created_by"?: string | null,"profile_id"?: string,"reason"?: string,"rule"?: string,"until"?: string | null
                  }
                  Relationships: [
                    {
      foreignKeyName: "suspensions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "suspensions_created_by_fkey"
      columns: ["created_by"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "suspensions_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "suspensions_profile_id_fkey"
      columns: ["profile_id"]
isOneToOne: true
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"topic_follows": {
                  Row: {
                    "created_at": string,"topic": string,"user_id": string
                  }
                  ComputedFields: never
                  Insert: {
                    "created_at"?: string,"topic": string,"user_id": string
                  }
                  Update: {
                    "created_at"?: string,"topic"?: string,"user_id"?: string
                  }
                  Relationships: [
                    {
      foreignKeyName: "topic_follows_topic_fkey"
      columns: ["topic"]
isOneToOne: false
      referencedRelation: "topic_stats"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "topic_follows_topic_fkey"
      columns: ["topic"]
isOneToOne: false
      referencedRelation: "topics"
      referencedColumns: ["slug"]
    },{
      foreignKeyName: "topic_follows_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "topic_follows_user_id_fkey"
      columns: ["user_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"topics": {
                  Row: {
                    "name": string,"position": number,"slug": string
                  }
                  ComputedFields: never
                  Insert: {
                    "name": string,"position"?: number,"slug": string
                  }
                  Update: {
                    "name"?: string,"position"?: number,"slug"?: string
                  }
                  Relationships: [
                    
                  ]
                }
          }
          Views: {
            "comment_like_counts": {
                  Row: {
                    "comment_id": number | null,"likes": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "comment_likes_comment_id_fkey"
      columns: ["comment_id"]
isOneToOne: false
      referencedRelation: "comments"
      referencedColumns: ["id"]
    }
                  ]
                },"listed_posts": {
                  Row: {
                    "author_id": string | null,"edited_at": string | null,"excerpt": string | null,"id": string | null,"live_at": string | null,"pin_color": string | null,"pinned": boolean | null,"preview_description": string | null,"preview_image_url": string | null,"published_at": string | null,"ranked": boolean | null,"read_count": number | null,"scheduled_at": string | null,"search_vector": unknown,"slug": string | null,"status": string | null,"title": string | null,"view_count": number | null,"word_count": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "author_id"?: string | null,"edited_at"?: string | null,"excerpt"?: string | null,"id"?: string | null,"live_at"?: string | null,"pin_color"?: string | null,"pinned"?: boolean | null,"preview_description"?: string | null,"preview_image_url"?: string | null,"published_at"?: string | null,"ranked"?: boolean | null,"read_count"?: number | null,"scheduled_at"?: string | null,"search_vector"?: unknown,"slug"?: string | null,"status"?: string | null,"title"?: string | null,"view_count"?: number | null,"word_count"?: number | null
                         }
                        Update: {
                           "author_id"?: string | null,"edited_at"?: string | null,"excerpt"?: string | null,"id"?: string | null,"live_at"?: string | null,"pin_color"?: string | null,"pinned"?: boolean | null,"preview_description"?: string | null,"preview_image_url"?: string | null,"published_at"?: string | null,"ranked"?: boolean | null,"read_count"?: number | null,"scheduled_at"?: string | null,"search_vector"?: unknown,"slug"?: string | null,"status"?: string | null,"title"?: string | null,"view_count"?: number | null,"word_count"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"post_counts": {
                  Row: {
                    "comments": number | null,"post_id": string | null,"reactions": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "comments"?: never,"post_id"?: string | null,"reactions"?: never
                         }
                        Update: {
                           "comments"?: never,"post_id"?: string | null,"reactions"?: never
                         }
                        Relationships: [
                    
                  ]
                },"profile_stats": {
                  Row: {
                    "followers": number | null,"following": number | null,"id": string | null,"posts": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"reaction_counts": {
                  Row: {
                    "count": number | null,"emoji": string | null,"post_id": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reactions_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"repost_counts": {
                  Row: {
                    "post_id": string | null,"reposts": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "listed_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "post_counts"
      referencedColumns: ["post_id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "trending_posts"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "reposts_post_id_fkey"
      columns: ["post_id"]
isOneToOne: false
      referencedRelation: "visible_posts"
      referencedColumns: ["id"]
    }
                  ]
                },"topic_stats": {
                  Row: {
                    "followers": number | null,"name": string | null,"position": number | null,"posts": number | null,"posts_this_week": number | null,"slug": string | null
                  }
                  ComputedFields: never
                  Relationships: [
                    
                  ]
                },"trending_posts": {
                  Row: {
                    "author_id": string | null,"edited_at": string | null,"excerpt": string | null,"id": string | null,"live_at": string | null,"pin_color": string | null,"pinned": boolean | null,"preview_description": string | null,"preview_image_url": string | null,"published_at": string | null,"ranked": boolean | null,"raw": number | null,"read_count": number | null,"scheduled_at": string | null,"score": number | null,"search_vector": unknown,"slug": string | null,"status": string | null,"title": string | null,"view_count": number | null,"word_count": number | null
                  }
                  ComputedFields: never
                  Relationships: [
                    {
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                },"visible_posts": {
                  Row: {
                    "author_id": string | null,"edited_at": string | null,"excerpt": string | null,"id": string | null,"live_at": string | null,"pin_color": string | null,"pinned": boolean | null,"preview_description": string | null,"preview_image_url": string | null,"published_at": string | null,"ranked": boolean | null,"read_count": number | null,"scheduled_at": string | null,"search_vector": unknown,"slug": string | null,"status": string | null,"title": string | null,"view_count": number | null,"word_count": number | null
                  }
                  ComputedFields: never
                  Insert: {
                           "author_id"?: string | null,"edited_at"?: string | null,"excerpt"?: string | null,"id"?: string | null,"live_at"?: string | null,"pin_color"?: string | null,"pinned"?: boolean | null,"preview_description"?: string | null,"preview_image_url"?: string | null,"published_at"?: string | null,"ranked"?: boolean | null,"read_count"?: number | null,"scheduled_at"?: string | null,"search_vector"?: unknown,"slug"?: string | null,"status"?: string | null,"title"?: string | null,"view_count"?: number | null,"word_count"?: number | null
                         }
                        Update: {
                           "author_id"?: string | null,"edited_at"?: string | null,"excerpt"?: string | null,"id"?: string | null,"live_at"?: string | null,"pin_color"?: string | null,"pinned"?: boolean | null,"preview_description"?: string | null,"preview_image_url"?: string | null,"published_at"?: string | null,"ranked"?: boolean | null,"read_count"?: number | null,"scheduled_at"?: string | null,"search_vector"?: unknown,"slug"?: string | null,"status"?: string | null,"title"?: string | null,"view_count"?: number | null,"word_count"?: number | null
                         }
                        Relationships: [
                    {
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profile_stats"
      referencedColumns: ["id"]
    },{
      foreignKeyName: "posts_author_id_fkey"
      columns: ["author_id"]
isOneToOne: false
      referencedRelation: "profiles"
      referencedColumns: ["id"]
    }
                  ]
                }
          }
          Functions: {
            "accept_friend_request":
{ Args: { "p_from": string }; Returns: undefined
                           },
"account_exists":
{ Args: { "p_email": string }; Returns: boolean
                           },
"befriend":
{ Args: { "p_a": string,"p_b": string }; Returns: undefined
                           },
"blocked_sites_list":
{ Args: Record<PropertyKey, never>; Returns: {
              "added_by_handle": string,"created_at": string,"domain": string,"note": string
            }[]
                           },
"block_site":
{ Args: { "p_domain": string,"p_note"?: string }; Returns: undefined
                           },
"blocked_with_me":
{ Args: { "p_other": string }; Returns: boolean
                           },
"blocks_me":
{ Args: { "p_user": string }; Returns: boolean
                           },
"blog_posts":
{ Args: { "p_author_id": string,"p_before_at"?: string,"p_before_id"?: string,"p_exclude_pinned"?: boolean,"p_limit"?: number,"p_query"?: string,"p_section_id"?: string }; Returns: {
              "author_id": string | null,
"edited_at": string | null,
"excerpt": string | null,
"id": string | null,
"live_at": string | null,
"pin_color": string | null,
"pinned": boolean | null,
"preview_description": string | null,
"preview_image_url": string | null,
"published_at": string | null,
"ranked": boolean | null,
"read_count": number | null,
"scheduled_at": string | null,
"search_vector": unknown,
"slug": string | null,
"status": string | null,
"title": string | null,
"view_count": number | null,
"word_count": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "listed_posts"
        isOneToOne: false
        isSetofReturn: true
      } },
"can_invite":
{ Args: { "p_user": string }; Returns: boolean
                           },
"can_view_post":
{ Args: { "p": Omit<Database["public"]['Tables']["posts"]['Row'], Database["public"]['Tables']["posts"]['ComputedFields']>,"p_viewer": string }; Returns: boolean
                           },
"check_friend_request":
{ Args: { "p_from": string,"p_to": string }; Returns: undefined
                           },
"check_statement":
{ Args: { "p_reason": string,"p_restricts": boolean,"p_rule": string }; Returns: undefined
                           },
"claim_activity_emails":
{ Args: { "p_limit"?: number }; Returns: {
              "email": string,"items": Json,"locale": string,"user_id": string
            }[]
                           },
"claim_digests":
{ Args: { "p_limit"?: number }; Returns: {
              "email": string,"following": boolean,"locale": string,"since": string,"trending": boolean,"user_id": string
            }[]
                           },
"claim_invite":
{ Args: { "p_hash": string,"p_user": string }; Returns: string
                           },
"claim_message_emails":
{ Args: { "p_limit"?: number }; Returns: {
              "email": string,"items": Json,"locale": string,"user_id": string
            }[]
                           },
"claim_post_emails":
{ Args: { "p_limit"?: number }; Returns: {
              "author_handle": string,"author_id": string,"author_name": string,"deliver": boolean,"email": string,"id": number,"locale": string,"post_excerpt": string,"post_id": string,"post_slug": string,"post_title": string,"recipient_id": string
            }[]
                           },
"claim_push_batch":
{ Args: { "p_limit"?: number }; Returns: {
              "actor_id": string,"comment_id": number,"data": Json,"emoji": string,"id": number,"kind": string,"post_id": string,"read_at": string,"recipient_id": string,"visible_at": string
            }[]
                           },
"close_reports":
{ Args: { "p_id": string,"p_status": string,"p_type": string }; Returns: undefined
                           },
"conversation_open_to_me":
{ Args: { "p_conversation": string }; Returns: boolean
                           },
"conversations_page":
{ Args: { "p_limit"?: number }; Returns: {
              "id": string,"last_at": string,"last_body": string,"last_removed": boolean,"last_sender_id": string,"other_id": string,"unread": boolean
            }[]
                           },
"delete_account":
{ Args: { "p_user": string }; Returns: undefined
                           },
"delete_comment":
{ Args: { "p_comment_id": number }; Returns: undefined
                           },
"digest_posts":
{ Args: { "p_following": boolean,"p_since": string,"p_trending": boolean,"p_user": string }; Returns: {
              "author_handle": string,"author_name": string,"excerpt": string,"live_at": string,"post_id": string,"section": string,"slug": string,"title": string
            }[]
                           },
"dismiss_reports":
{ Args: { "p_id": string,"p_reason"?: string,"p_type": string }; Returns: undefined
                           },
"doc_text":
{ Args: { "doc": Json }; Returns: string
                           },
"fade_slowness":
{ Args: { "p_word_count": number }; Returns: number
                           },
"follow_counts":
{ Args: { "p_profile": string }; Returns: {
              "followers": number,"following": number
            }[]
                           },
"follow_list":
{ Args: { "p_limit"?: number,"p_list": string,"p_offset"?: number,"p_profile": string,"p_query"?: string }; Returns: {
              "followed_at": string,"follows_you": boolean,"friend": boolean,"profile_id": string
            }[]
                           },
"following_feed":
{ Args: { "p_before_at"?: string,"p_before_key"?: string,"p_limit"?: number }; Returns: {
              "feed_at": string,"feed_key": string,"note": string,"note_by": string,"post_id": string,"recommender_count": number,"recommender_ids": (string)[]
            }[]
                           },
"follows_visible":
{ Args: { "p_profile": string }; Returns: boolean
                           },
"forget_comment_text":
{ Args: { "p_comment": number }; Returns: undefined
                           },
"forget_old_views":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"forget_unconfirmed_accounts":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"get_post_by_slug":
{ Args: { "p_author_id": string,"p_slug": string }; Returns: {
              "announced_at": string | null,
"audience": string,
"author_id": string,
"comments_enabled": boolean,
"content": NonNullable<Json>,
"created_at": string,
"edited_at": string | null,
"excerpt": string,
"format": string,
"id": string,
"imported_from": string | null,
"is_blank": boolean | null,
"moderation": string,
"moderation_reason": string,
"moderation_rule": string,
"pin_color": string | null,
"pinned": boolean,
"pinned_at": string | null,
"preview_description": string | null,
"preview_image_url": string | null,
"published_at": string | null,
"ranked": boolean,
"reactions_enabled": boolean,
"read_count": number,
"scheduled_at": string | null,
"search_vector": unknown,
"slug": string,
"social_description": string | null,
"social_image_url": string | null,
"social_title": string | null,
"status": string,
"title": string,
"updated_at": string,
"view_count": number,
"word_count": number
            }[]
                          SetofOptions: {
        from: "*"
        to: "posts"
        isOneToOne: false
        isSetofReturn: true
      } },
"give_back_email_budget":
{ Args: { "p_count": number }; Returns: undefined
                           },
"handle_status":
{ Args: { "p_handle": string }; Returns: string
                           },
"hold_for_review":
{ Args: { "p_check": string,"p_id": string,"p_type": string,"p_url": string }; Returns: boolean
                           },
"invite_link_inviter":
{ Args: { "p_hash": string }; Returns: string
                           },
"is_admin":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_blocked":
{ Args: { "p_blocked": string,"p_blocker": string }; Returns: boolean
                           },
"is_friend":
{ Args: { "p_owner": string,"p_viewer": string }; Returns: boolean
                           },
"is_moderator":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_placeholder_handle":
{ Args: { "p_handle": string }; Returns: boolean
                           },
"is_push_service":
{ Args: { "p_endpoint": string }; Returns: boolean
                           },
"is_reserved_handle":
{ Args: { "p_handle": string }; Returns: boolean
                           },
"is_retired_handle":
{ Args: { "p_handle": string }; Returns: boolean
                           },
"is_service_role":
{ Args: Record<PropertyKey, never>; Returns: boolean
                           },
"is_settled":
{ Args: { "p_profile": string }; Returns: boolean
                           },
"is_suspended":
{ Args: { "p_user": string }; Returns: boolean
                           },
"join_by_invite":
{ Args: { "p_inviter": string }; Returns: string
                           },
"make_official":
{ Args: { "p_user": string }; Returns: undefined
                           },
"mark_conversation_read":
{ Args: { "p_conversation": string }; Returns: undefined
                           },
"mark_post_emails_delivered":
{ Args: { "p_ids": (number)[] }; Returns: undefined
                           },
"media_visible":
{ Args: { "p_owner": string,"p_path": string }; Returns: boolean
                           },
"mention_suggestions":
{ Args: { "p_limit"?: number,"p_post"?: string,"p_query": string }; Returns: {
              "avatar_url": string,"display_name": string,"friend": boolean,"handle": string,"profile_id": string
            }[]
                           },
"moderate_comment":
{ Args: { "p_comment": number,"p_reason"?: string,"p_remove": boolean,"p_rule"?: string }; Returns: undefined
                           },
"moderate_message":
{ Args: { "p_message": number,"p_reason"?: string,"p_remove": boolean,"p_rule"?: string }; Returns: undefined
                           },
"moderate_post":
{ Args: { "p_hide": boolean,"p_post": string,"p_reason"?: string,"p_rule"?: string }; Returns: undefined
                           },
"moderation_queue":
{ Args: { "p_limit"?: number }; Returns: {
              "details": (string)[] | null,"first_at": string,"flags": Json,"last_at": string,"reasons": (string)[],"reports": number,"target_id": string,"target_type": string
            }[]
                           },
"moderator_may_open":
{ Args: { "p": Omit<Database["public"]['Tables']["posts"]['Row'], Database["public"]['Tables']["posts"]['ComputedFields']> }; Returns: boolean
                           },
"my_invite_link":
{ Args: Record<PropertyKey, never>; Returns: {
              "expires_at": string,"token_enc": string,"uses": number
            }[]
                           },
"next_digest_at":
{ Args: { "p_after"?: string }; Returns: string
                           },
"notification_groups":
{ Args: { "p_limit": number,"p_tab": string,"p_time_zone"?: string }; Returns: {
              "actor_count": number,"actor_ids": (string)[],"emojis": (string)[],"latest_id": number,"unread": boolean
            }[]
                           },
"notify":
{ Args: { "p_actor": string,"p_comment"?: number,"p_emoji"?: string,"p_kind": string,"p_post"?: string,"p_recipient": string }; Returns: undefined
                           },
"notify_moderation":
{ Args: { "p_comment": number,"p_kind": string,"p_post": string,"p_reason": string,"p_recipient": string,"p_rule"?: string }; Returns: undefined
                           },
"open_post_source":
{ Args: { "p_post": string }; Returns: {
              "author_id": string,"topics": (string)[]
            }[]
                           },
"post_accepts":
{ Args: { "p_kind": string,"p_post_id": string }; Returns: boolean
                           },
"post_can_be_saved":
{ Args: { "p_post": string }; Returns: boolean
                           },
"post_engagement":
{ Args: { "p_author": string,"p_post": string }; Returns: {
              "commenters": number,"reactors": number,"reposters": number
            }[]
                           },
"post_interest":
{ Args: { "p_commenters": number,"p_reactors": number,"p_reads": number,"p_reposters": number,"p_views": number }; Returns: number
                           },
"post_is_listed":
{ Args: { "p": Omit<Database["public"]['Tables']["posts"]['Row'], Database["public"]['Tables']["posts"]['ComputedFields']> }; Returns: boolean
                           },
"post_is_live":
{ Args: { "p": Omit<Database["public"]['Tables']["posts"]['Row'], Database["public"]['Tables']["posts"]['ComputedFields']> }; Returns: boolean
                           },
"post_media":
{ Args: { "p_ids": (string)[] }; Returns: {
              "audience": string,"comments_enabled": boolean,"content": Json,"cover": Json,"format": string,"id": string,"photo_count": number,"reactions": Json,"reactions_enabled": boolean
            }[]
                           },
"post_visible":
{ Args: { "p_post_id": string }; Returns: boolean
                           },
"post_visible_to_me":
{ Args: { "p": Omit<Database["public"]['Tables']["posts"]['Row'], Database["public"]['Tables']["posts"]['ComputedFields']> }; Returns: boolean
                           },
"prepare_account_deletion":
{ Args: { "p_user": string }; Returns: undefined
                           },
"rank_post":
{ Args: { "p_post": string,"p_ranked": boolean,"p_reason"?: string }; Returns: undefined
                           },
"ranking_age":
{ Args: { "p_live_at": string,"p_word_count": number }; Returns: number
                           },
"ranking_breakdown":
{ Args: { "p_limit"?: number }; Returns: {
              "age_hours": number,"author_id": string,"commenters": number,"interest": number,"live_at": string,"post_id": string,"ranked": boolean,"reactors": number,"reads": number,"reposters": number,"score": number,"slowness": number,"slug": string,"title": string,"views": number,"word_count": number
            }[]
                           },
"record_read":
{ Args: { "p_post_id": string,"p_viewer": string }; Returns: boolean
                           },
"record_view":
{ Args: { "p_post_id": string,"p_source"?: string,"p_viewer": string,"p_viewer_id"?: string }; Returns: boolean
                           },
"redeem_invite":
{ Args: { "p_hash": string }; Returns: string
                           },
"register_push_subscription":
{ Args: { "p_auth": string,"p_endpoint": string,"p_p256dh": string,"p_user_agent"?: string }; Returns: undefined
                           },
"related_posts":
{ Args: { "p_limit"?: number,"p_post": string }; Returns: {
              "post_id": string,"score": number
            }[]
                           },
"release_activity_emails":
{ Args: { "p_users": (string)[] }; Returns: undefined
                           },
"release_post_emails":
{ Args: { "p_ids": (number)[] }; Returns: undefined
                           },
"reply_accepts":
{ Args: { "p_parent": number }; Returns: boolean
                           },
"require_moderator":
{ Args: Record<PropertyKey, never>; Returns: undefined
                           },
"retry_digests":
{ Args: { "p_users": (string)[] }; Returns: undefined
                           },
"safe_time_zone":
{ Args: { "p_zone": string }; Returns: string
                           },
"saved_posts_page":
{ Args: { "p_limit": number,"p_offset": number,"p_oldest"?: boolean }; Returns: {
              "author_id": string,"edited_at": string,"excerpt": string,"id": string,"pin_color": string,"pinned": boolean,"preview_description": string,"preview_image_url": string,"published_at": string,"scheduled_at": string,"slug": string,"status": string,"title": string,"view_count": number,"word_count": number
            }[]
                           },
"search_posts":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_query": string }; Returns: {
              "author_id": string | null,
"edited_at": string | null,
"excerpt": string | null,
"id": string | null,
"live_at": string | null,
"pin_color": string | null,
"pinned": boolean | null,
"preview_description": string | null,
"preview_image_url": string | null,
"published_at": string | null,
"ranked": boolean | null,
"read_count": number | null,
"scheduled_at": string | null,
"search_vector": unknown,
"slug": string | null,
"status": string | null,
"title": string | null,
"view_count": number | null,
"word_count": number | null
            }[]
                          SetofOptions: {
        from: "*"
        to: "listed_posts"
        isOneToOne: false
        isSetofReturn: true
      } },
"section_visible":
{ Args: { "s": Omit<Database["public"]['Tables']["sections"]['Row'], Database["public"]['Tables']["sections"]['ComputedFields']> }; Returns: boolean
                           },
"send_friend_request":
{ Args: { "p_to": string }; Returns: string
                           },
"send_message":
{ Args: { "p_body": string,"p_reply_to"?: number,"p_to": string }; Returns: number
                           },
"set_invite_link":
{ Args: { "p_enc": string,"p_hash": string }; Returns: string
                           },
"set_post_sections":
{ Args: { "p_post_id": string,"p_section_ids": (string)[] }; Returns: undefined
                           },
"set_post_topics":
{ Args: { "p_post_id": string,"p_topics": (string)[] }; Returns: undefined
                           },
"slug_available":
{ Args: { "p_post_id"?: string,"p_slug": string }; Returns: boolean
                           },
"suggested_blogs":
{ Args: { "p_limit"?: number }; Returns: {
              "profile_id": string,"reason": string,"score": number
            }[]
                           },
"suspend_account":
{ Args: { "p_reason"?: string,"p_remove_comments"?: boolean,"p_rule"?: string,"p_until": string,"p_user": string }; Returns: undefined
                           },
"suspended_among":
{ Args: { "p_users": (string)[] }; Returns: string[]
                           },
"take_down_comment":
{ Args: { "p_action": string,"p_comment": number,"p_moderator": string,"p_reason": string,"p_rule"?: string,"p_state": string }; Returns: string
                           },
"take_email_budget":
{ Args: { "p_limit": number,"p_want": number }; Returns: number
                           },
"take_link_check":
{ Args: { "p_limit": number }; Returns: boolean
                           },
"topic_counts":
{ Args: Record<PropertyKey, never>; Returns: {
              "followers": number,"posts": number,"posts_this_week": number,"topic": string
            }[]
                           },
"topic_posts":
{ Args: { "p_limit"?: number,"p_offset"?: number,"p_sort"?: string,"p_topic": string }; Returns: {
              "post_id": string,"score": number
            }[]
                           },
"topics_feed":
{ Args: { "p_limit"?: number,"p_offset"?: number }; Returns: {
              "post_id": string,"score": number,"topic": string
            }[]
                           },
"trending_scores":
{ Args: Record<PropertyKey, never>; Returns: {
              "author_id": string,"edited_at": string,"excerpt": string,"id": string,"live_at": string,"pin_color": string,"pinned": boolean,"preview_description": string,"preview_image_url": string,"published_at": string,"ranked": boolean,"raw": number,"read_count": number,"scheduled_at": string,"score": number,"search_vector": unknown,"slug": string,"status": string,"title": string,"view_count": number,"word_count": number
            }[]
                           },
"unblock_site":
{ Args: { "p_domain": string }; Returns: undefined
                           },
"unnotify":
{ Args: { "p_actor": string,"p_comment"?: number,"p_emoji"?: string,"p_kind": string,"p_post"?: string,"p_recipient": string }; Returns: undefined
                           },
"unread_conversations":
{ Args: Record<PropertyKey, never>; Returns: number
                           },
"unsuspend_account":
{ Args: { "p_reason"?: string,"p_user": string }; Returns: undefined
                           },
"valid_profile_links":
{ Args: { "links": (string)[] }; Returns: boolean
                           },
"writer_stats":
{ Args: { "p_days"?: number,"p_time_zone"?: string }; Returns: Json
                           }
          }
          Enums: {
            [_ in never]: never
          }
          CompositeTypes: {
            [_ in never]: never
          }
        }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
  ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
      Row: infer R
    }
    ? R
    : never
  : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Insert: infer I
    }
    ? I
    : never
  : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
  ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
      Update: infer U
    }
    ? U
    : never
  : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
  ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
  : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
  ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
  : never

export const Constants = {
  "graphql_public": {
          Enums: {
            
          }
        },"public": {
          Enums: {
            
          }
        }
} as const
