<!-- Historical design below. Current implemented schema, including activity and template grant foreign keys: ../backend/db/schema.mmd. Activity access is enforced by tpl_activity middleware; see ../api_list.md. -->

classDiagram
    direction TB

    class roles {
        +int id PK
        +string role_code UK "PRINCIPAL, CURR_HEAD, OBSERVER, NO_SCORE..."
        +string name "校長 / 課程主任 / 觀課者 / 觀課者[不評分]"
        +string permission "Template"
        +decimal weight "✅ 預設角色分數權重 (如 40, 30, 20, 0)"
        +string author FK "連去 users.user_id"
        +datetime create_at
        +datetime update_at
    }

    class users {
        +int id PK
        +string user_id UK "✅ 唯一識別碼 (如 T001 / USR_xxx)"
        +string chi_name "中文姓名"
        +string eng_name "英文姓名"
        +string role_code FK "✅ 系統預設角色 (連去 roles.role_code)"
        +boolean is_active "帳號啟用狀態"
        +datetime create_at
        +datetime update_at
    }

    class subjects {
        +int id PK
        +string subject_code UK "✅ 唯一科目代碼 (如 CHI, ENG, MATH)"
        +string title "科目名稱"
        +string author FK "連去 users.user_id"
        +datetime create_at
        +datetime update_at
    }

    class courses {
        +int id PK
        +string course_code UK "✅ 唯一課堂隨機碼 (如 CRS_8f9K2m)"
        +string subject_code FK "✅ 連去 subjects.subject_code"
        +string teacher_id FK "被觀課老師 (連去 users.user_id)"
        +json observers_id "指派觀課員陣列 [('id':'T002', 'role_code':'CURR_HEAD', 'weight':30) ]"
        +string class_name "✅ 班別 (如 4A)"
        +decimal final_weighted_score "✅ 全課堂最終加權平均總分"
        +string description "課堂描述/備註"
        +date date "預定觀課日期"
        +string time_period "節數/時段"
        +datetime deadline "評分截止時間"
        +string author FK "連去 users.user_id"
        +datetime create_at
        +datetime update_at
    }

    class observers_info {
        <<✅ 觀課表頭與個人計分總結檔>>
        <<🔒 UNIQUE(course_code, observer_id)>>
        +int id PK
        +string course_code FK "✅ 連去 courses.course_code"
        +string observer_id FK "✅ 觀課者 (連去 users.user_id)"
        +int period_time "觀課時間(分鐘)"
        +date actual_date "實際觀課日期"
        +int learning_stage "✅ 學習階段 (1-4)"
        +boolean student_count_over_25 "多於25人(true) / 25人或以下(false)"
        +string teaching_language "廣東話 / 英語 / 普通話 / 中英夾雜 / 其他"
        +string teaching_language_other "其他教學語言註明"
        +boolean is_language_policy "配合學校教學語言政策 (是/否)"
        +boolean is_co_teaching "協作教學"
        +boolean is_ai_assisted "利用人工智能輔助學與教"
        +string subject_relation_type "本科 / 非本科"
        +int calc_E "✅ 個人 E 計算結果"
        +int calc_F "✅ 個人 F 計算結果"
        +int calc_G "✅ 個人 G 計算結果"
        +int calc_H "✅ 個人 H 計算結果"
        +int calc_I "✅ 個人 I 計算結果"
        +int calc_J "✅ 個人 J 計算結果"
        +string submit_status "DRAFT / SUBMITTED"
        +datetime create_at
        +datetime update_at
    }

    class question_mapping {
        +int id PK
        +string question_code UK "✅ 唯一題目碼 (如 B1~B13, B1_C_01, B1_D_01)"
        +string category "學習過程 / 學習表現 / 教學組織 / 教學過程 / 回饋及跟進"
        +string tier_2 "態度興趣及動機 / 學習目標..."
        +string question "題目或描述詞文字"
        +string input_type "✅ A(清單) / B(1-4分) / C(圈選) / D(文字)"
        +string author FK "連去 users.user_id"
        +datetime create_at
        +datetime update_at
    }

    class questionnaire {
        <<🔒 UNIQUE(course_code, observer_id, question_code)>>
        +int id PK
        +string course_code FK "✅ 連去 courses.course_code"
        +string observer_id FK "✅ 填表觀課者 (連去 users.user_id)"
        +string question_code FK "✅ 連去 question_mapping.question_code"
        +int score "Type B: 1~4分 (其餘為 NULL)"
        +text description "Type A/C/D: 圈選結果或觀察顯證文字"
        +string author FK "連去 users.user_id"
        +datetime create_at
        +datetime update_at
    }

    class grade_mapping {
        +int id PK
        +int grade_code UK "✅ 1, 2, 3, 4"
        +int grade "1, 2, 3, 4"
        +string title "欠佳 / 尚可 / 良好 / 優異"
        +string description "簡短描述"
        +text detail "詳細指標說明"
        +string author FK "連去 users.user_id"
        +datetime create_at
        +datetime update_at
    }

    class audit {
        +int audit_id PK
        +string author_id FK "✅ 操作者 (連去 users.user_id)"
        +string course_code FK "✅ 相關課堂 (連去 courses.course_code)"
        +string question_code "相關題目代碼 (Nullable)"
        +string action "CREATE / UPDATE / SUBMIT"
        +text details "變更內容明細"
        +datetime create_at
    }

    %% 核心關聯
    roles "1" --> "0..*" users : "role_code (系統預設角色)"
    roles "1..*" ..> "0..*" courses : "observers_id JSON (指派課堂角色與權重)"
    subjects "1" --> "0..*" courses : "subject_code (所屬科目)"
    users "1" --> "0..*" courses : "teacher_id = user_id (被觀課老師)"
    
    courses "1" --> "0..*" observers_info : "course_code (課堂表頭與個人快照)"
    users "1" --> "0..*" observers_info : "observer_id = user_id (填表人)"
    observers_info "1" --> "0..*" questionnaire : "course_code + observer_id (表頭與明細對應)"
    
    courses "1" --> "0..*" questionnaire : "course_code (所屬課堂)"
    users "1" --> "0..*" questionnaire : "observer_id = user_id (評分觀課員)"
    question_mapping "1" --> "0..*" questionnaire : "question_code (對應題目)"
    grade_mapping "1" ..> "0..*" questionnaire : "score = grade_code (分數對照)"
    
    users "1" --> "0..*" audit : "author_id = user_id (操作紀錄)"
    courses "1" --> "0..*" audit : "course_code (課堂操作紀錄)"
