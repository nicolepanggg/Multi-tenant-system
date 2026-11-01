<!-- Historical design below. Current implemented schema: ../backend/db/schema.mmd. Activity records are school-scoped with automatic author attribution; developers have read-only cross-school activity APIs. See ../api_list.md. -->

classDiagram
direction LR

class Account {
  <<table>>
  +string id PK
  +string name
  +string email UK
  +AccountRole role
  +boolean enabled
  +datetime created_at
  +datetime updated_at
}

class AccountRole {
  <<enumeration>>
  super_admin
  admin
  observer
  teacher
  viewer
}

class Course {
  <<table>>
  +string id PK
  +string name
  +string subject
  +date deadline
  +string description
  +datetime created_at
  +datetime updated_at
}

class Lesson {
  <<table>>
  +string id PK
  +string course_id FK
  +string teacher_id FK
  +date observation_date
  +json details
  +datetime created_at
  +datetime updated_at
}

class LessonDetails {
  <<JSON>>
  +integer revision
  +string className
  +string subject
  +string topic
  +string time
  +integer duration
  +integer studentCount
  +string_list languages
  +boolean aiAssisted
  +boolean collaborative
  +boolean_or_null policyCompliant
  +integer stage
  +string delivery
  +LessonStatus status
  +string summary
  +datetime approvedAt
  +datetime releasedAt
}

class LessonStatus {
  <<enumeration>>
  scheduled
  in_progress
  in_review
  finalised
  released
}

class ObserverReport {
  <<table>>
  +string lesson_id PK, FK
  +string observer_id PK, FK
  +boolean submitted
  +boolean can_score
  +decimal weight
  +json report
  +datetime updated_at
}

class ObserverReportData {
  <<JSON>>
  +string staffId
  +boolean canScore
  +decimal weight
  +boolean submitted
  +map ratings
  +string strengths
  +string improvements
  +string other
}

class Rating {
  <<JSON>>
  +integer_or_null score
  +string evidence
  +string_list descriptors
}

class QuestionMapping {
  <<table>>
  +integer id PK
  +string category
  +string tier_2
  +string question
  +string author FK
  +datetime create_at
  +datetime update_at
  +string question_code UK
  +QuestionInputType input_type
  +boolean is_negative
}

class QuestionInputType {
  <<enumeration>>
  A_checkbox
  B_score_1_to_4
  C_radio
  D_text
}

class RolePermission {
  <<table>>
  +AccountRole role PK
  +string permission PK
}

class AuditLog {
  <<table>>
  +integer id PK
  +string actor_id logical_ref
  +string action
  +string target_id
  +datetime created_at
}

class AccountCredential {
  <<table>>
  +string account_id PK, FK
  +string password_hash
  +integer version
  +datetime updated_at
}

class AuthSession {
  <<table>>
  +string token_hash PK
  +string account_id FK
  +integer credential_version
  +integer created_at_ms
  +integer last_seen_ms
  +integer expires_at_ms
}

class LoginAttempt {
  <<table>>
  +string bucket_hash PK
  +integer attempts
  +integer window_start_ms
}

class AppSetting {
  <<table>>
  +string setting_key PK
  +json setting_value
  +string updated_by logical_ref
  +datetime updated_at
}

class SchoolYear {
  <<table>>
  +string label PK
  +date starts_on
  +date ends_on
  +boolean is_current
  +string updated_by logical_ref
  +datetime updated_at
}

class LessonAIReport {
  <<table>>
  +integer id PK
  +string lesson_id FK
  +string created_by FK
  +string model
  +json result
  +datetime created_at
}

class SchemaMigration {
  <<infrastructure>>
  +string version PK
  +datetime applied_at
}

class AccountPolicyLock {
  <<infrastructure>>
  +integer id PK
}

Account --> AccountRole : role
LessonDetails --> LessonStatus : status
QuestionMapping --> QuestionInputType : input_type

Course "1" --> "0..*" Lesson : contains
Account "1" --> "0..*" Lesson : teaches
Lesson "1" *-- "1" LessonDetails : details JSON

Lesson "1" --> "0..*" ObserverReport : assignments and reports
Account "1" --> "0..*" ObserverReport : observes
ObserverReport "1" *-- "1" ObserverReportData : report JSON
ObserverReportData "1" *-- "0..*" Rating : ratings by question_code
QuestionMapping "1" ..> "0..*" Rating : defines criterion

Account "1" --> "0..*" QuestionMapping : authors
Account "1" --> "0..1" AccountCredential : authenticates with
Account "1" --> "0..*" AuthSession : owns
Account "1" --> "0..*" LessonAIReport : creates
Lesson "1" --> "0..*" LessonAIReport : has drafts

Account "0..*" ..> "0..*" RolePermission : role receives grants
Account "1" ..> "0..*" AuditLog : actor
Account "0..1" ..> "0..*" AppSetting : updated_by
Account "0..1" ..> "0..*" SchoolYear : updated_by
