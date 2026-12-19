-- supabase/seed-preview.sql
-- ============================================================================
-- LOCAL PREVIEW DATA — never applied by CI, never by `supabase db reset`.
-- ============================================================================
--
-- seed.sql is the e2e fixture: six books, four theses, three posts, each row
-- chosen so a spec can assert on it. That is the right size for a test and a
-- thin one for LOOKING at the site, where shelves, "Just added", trending and
-- the collection counts only read as designed with a few dozen records.
--
-- This file tops the local database up for previewing. It is additive and
-- idempotent (every insert is ON CONFLICT DO NOTHING, every id is in its own
-- `aaaaaaaa-…` range), so it can be run any number of times on top of
-- seed.sql and never changes a row the e2e suite depends on.
--
-- config.toml's [db.seed] sql_paths names ./seed.sql only, and the CI e2e job
-- seeds from that path — keep it that way, or the preview rows below change
-- what the specs see.
--
-- Run it against the LOCAL stack only:
--   docker exec -i supabase_db_e-library-ptec \
--     psql -U postgres -d postgres -v ON_ERROR_STOP=1 < supabase/seed-preview.sql
-- then restart `npm run dev` (homepage data is cached for five minutes).
--
-- No file rows: preview books have no PDF, so their pages say the file is not
-- available. Covers are the generated ones (cover_color).

BEGIN;

-- ── Taxonomy ────────────────────────────────────────────────────────────────
INSERT INTO public.categories (id, name, slug) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac001', 'Science',                  'science'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac002', 'English',                  'english'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac003', 'Educational Psychology',   'educational-psychology'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac004', 'Early Childhood',          'early-childhood')
ON CONFLICT (id) DO NOTHING;

-- ── Authors ─────────────────────────────────────────────────────────────────
INSERT INTO public.authors (id, name, slug, bio) VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa001', 'Keo Malis', 'keo-malis',
   'Science educator who designs low-cost laboratory activities for lower secondary schools.'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002', 'Heng Rithy', 'heng-rithy',
   'English language teacher-trainer and author of classroom phonics materials.'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa003', 'សុខ ចាន់ធី', 'សុខ-ចាន់ធី',
   'គ្រូឧទ្ទេសផ្នែកចិត្តវិទ្យាអប់រំ និងការអភិវឌ្ឍកុមារ។'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa004', 'Ministry of Education, Youth and Sport', 'moeys',
   NULL)
ON CONFLICT (id) DO NOTHING;

-- ── Books (18, published, staggered arrival dates and engagement) ───────────
-- created_at is staggered so "Just added" has an order; view/download counts
-- vary so trending and "Popular with PTEC students" rank something.
INSERT INTO public.books
  (id, title, slug, description, author_id, category_id, department_id, language,
   published_at, is_published, status, pages, cover_color, tags, publisher,
   view_count, download_count, created_at)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab001', 'Hands-on Science for Grade 7', 'hands-on-science-grade-7',
   'Thirty classroom experiments that need nothing more than water bottles, string and a candle, each tied to the Grade 7 curriculum.',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac001', '11111111-1111-4111-8111-1111111111d2', 'English',
   '2024-01-15', true, 'published', 142, '#0e7490', '{science,experiments,lower-secondary}', 'PTEC Press', 1840, 412, now() - interval '1 day'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab002', 'Phonics for Young Learners', 'phonics-for-young-learners',
   'A sequenced phonics programme for English beginners, with games, word lists and a weekly assessment sheet.',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac002', '11111111-1111-4111-8111-1111111111d1', 'English',
   '2023-08-01', true, 'published', 98, '#4338ca', '{english,phonics,reading}', 'PTEC Press', 2210, 530, now() - interval '2 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab003', 'ចិត្តវិទ្យាអប់រំសម្រាប់គ្រូ', 'educational-psychology-for-teachers-km',
   'សៀវភៅណែនាំអំពីរបៀបដែលសិស្សរៀន ការលើកទឹកចិត្ត និងការគ្រប់គ្រងអារម្មណ៍ក្នុងថ្នាក់រៀន។',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac003', '11111111-1111-4111-8111-1111111111d1', 'Khmer',
   '2022-11-20', true, 'published', 188, '#9333ea', '{psychology,motivation,learning}', 'PTEC Press', 1630, 389, now() - interval '3 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab004', 'Play-based Learning in the Early Years', 'play-based-learning-early-years',
   'Why play is the curriculum for children aged three to six, and how to plan, observe and assess it.',
   '22222222-2222-4222-8222-222222222202', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac004', '11111111-1111-4111-8111-1111111111d1', 'English',
   '2024-05-30', true, 'published', 120, '#db2777', '{early-childhood,play,assessment}', 'PTEC Press', 980, 214, now() - interval '4 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab005', 'គណិតវិទ្យា ថ្នាក់ទី៥', 'mathematics-grade-5-km',
   'សៀវភៅសិក្សាគោលគណិតវិទ្យាថ្នាក់ទី៥ ស្របតាមកម្មវិធីសិក្សាថ្មី។',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa004', '11111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-1111111111d1', 'Khmer',
   '2021-09-01', true, 'published', 164, '#b91c1c', '{mathematics,textbook,grade-5}', 'MoEYS', 3120, 902, now() - interval '5 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab006', 'ភាសាខ្មែរ ថ្នាក់ទី៤', 'khmer-language-grade-4-km',
   'សៀវភៅសិក្សាគោលភាសាខ្មែរថ្នាក់ទី៤ មានមេរៀនអាន សរសេរ និងវេយ្យាករណ៍។',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa004', '11111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-1111111111d1', 'Khmer',
   '2021-09-01', true, 'published', 176, '#a16207', '{khmer,textbook,grade-4}', 'MoEYS', 2890, 811, now() - interval '6 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab007', 'Lesson Planning that Works', 'lesson-planning-that-works',
   'A one-page lesson plan template, explained: objectives, the hook, guided practice, checks for understanding and the exit ticket.',
   '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-1111111111d1', 'English',
   '2023-03-12', true, 'published', 74, '#15803d', '{lesson-planning,pedagogy,practice}', 'PTEC Press', 2540, 640, now() - interval '8 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab008', 'Action Research for Classroom Teachers', 'action-research-classroom-teachers',
   'How to ask a question about your own class, collect evidence in a month, and write it up as a short report.',
   '22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-1111111111d3', 'English',
   '2024-10-02', true, 'published', 132, '#1e40af', '{action-research,methods,writing}', 'PTEC Press', 1420, 377, now() - interval '9 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab009', 'រូបវិទ្យាងាយយល់', 'physics-made-simple-km',
   'គោលគំនិតរូបវិទ្យាមូលដ្ឋាន ពន្យល់ដោយឧទាហរណ៍ពីជីវិតប្រចាំថ្ងៃ សម្រាប់អនុវិទ្យាល័យ។',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa001', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac001', '11111111-1111-4111-8111-1111111111d2', 'Khmer',
   '2022-06-18', true, 'published', 154, '#0369a1', '{physics,science,lower-secondary}', 'PTEC Press', 1180, 298, now() - interval '11 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab010', 'Teaching English Speaking Skills', 'teaching-english-speaking-skills',
   'Pair work, information gaps and role plays that get every pupil talking in a class of fifty.',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac002', '11111111-1111-4111-8111-1111111111d2', 'English',
   '2023-12-05', true, 'published', 110, '#6d28d9', '{english,speaking,activities}', 'PTEC Press', 1760, 455, now() - interval '13 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab011', 'Child Development from Birth to Eight', 'child-development-birth-to-eight',
   'Milestones in movement, language, thinking and social development, and what each means for the classroom.',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac004', '11111111-1111-4111-8111-1111111111d1', 'English',
   '2022-02-14', true, 'published', 206, '#be185d', '{child-development,early-childhood}', 'PTEC Press', 890, 201, now() - interval '15 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab012', 'វិទ្យាសាស្ត្រ ថ្នាក់ទី៦', 'science-grade-6-km',
   'សៀវភៅសិក្សាគោលវិទ្យាសាស្ត្រថ្នាក់ទី៦ រួមមានជីវវិទ្យា រូបវិទ្យា និងគីមីវិទ្យាមូលដ្ឋាន។',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa004', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac001', '11111111-1111-4111-8111-1111111111d1', 'Khmer',
   '2021-09-01', true, 'published', 158, '#047857', '{science,textbook,grade-6}', 'MoEYS', 2410, 702, now() - interval '18 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab013', 'Motivation in the Classroom', 'motivation-in-the-classroom',
   'Self-determination theory made practical: autonomy, competence and belonging in everyday lessons.',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa003', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaac003', '11111111-1111-4111-8111-1111111111d3', 'English',
   '2024-02-27', true, 'published', 92, '#7e22ce', '{motivation,psychology,engagement}', 'PTEC Press', 1310, 330, now() - interval '21 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab014', 'Geometry with Paper Folding', 'geometry-with-paper-folding',
   'Angles, symmetry and area taught through origami — every lesson needs only a sheet of paper.',
   '22222222-2222-4222-8222-222222222204', '11111111-1111-4111-8111-111111111104', '11111111-1111-4111-8111-1111111111d2', 'English',
   '2023-07-09', true, 'published', 68, '#c2410c', '{geometry,mathematics,hands-on}', 'PTEC Press', 760, 188, now() - interval '25 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab015', 'រឿងនិទានខ្មែរសម្រាប់កុមារ', 'khmer-folktales-for-children-km',
   'ការប្រមូលរឿងនិទានខ្មែរប្រពៃណីចំនួនម្ភៃរឿង សម្រាប់អានឮៗក្នុងថ្នាក់។',
   '22222222-2222-4222-8222-222222222203', '11111111-1111-4111-8111-111111111103', '11111111-1111-4111-8111-1111111111d1', 'Khmer',
   '2020-04-13', true, 'published', 96, '#92400e', '{folktales,khmer,reading-aloud}', 'Angkor Publishing', 1950, 520, now() - interval '30 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab016', 'Writing a Thesis: A Step-by-Step Guide', 'writing-a-thesis-step-by-step',
   'From choosing a topic to the viva: structure, literature review, methods, and how to cite in APA 7.',
   '22222222-2222-4222-8222-222222222201', '11111111-1111-4111-8111-111111111101', '11111111-1111-4111-8111-1111111111d3', 'English',
   '2024-09-01', true, 'published', 184, '#1d4ed8', '{thesis,academic-writing,research}', 'PTEC Press', 2680, 744, now() - interval '35 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab017', 'Digital Tools for Teachers', 'digital-tools-for-teachers',
   'Free tools that work on a phone and offline: quizzes, slides, recording pupils reading, and sharing work with parents.',
   'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaa002', '11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-1111111111d3', 'English',
   '2025-01-20', true, 'published', 80, '#0f766e', '{digital,technology,teaching}', 'PTEC Press', 1490, 361, now() - interval '40 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaab018', 'ការវាយតម្លៃក្នុងថ្នាក់រៀន', 'classroom-assessment-km',
   'វិធីវាយតម្លៃសិស្សដោយមិនចាំបាច់ប្រឡង៖ ការសង្កេត បញ្ជីត្រួតពិនិត្យ និងការផ្ដល់មតិត្រឡប់។',
   '22222222-2222-4222-8222-222222222202', '11111111-1111-4111-8111-111111111102', '11111111-1111-4111-8111-1111111111d2', 'Khmer',
   '2023-10-10', true, 'published', 112, '#4d7c0f', '{assessment,feedback,khmer}', 'PTEC Press', 1070, 266, now() - interval '45 days')
ON CONFLICT (id) DO NOTHING;

-- ── Theses (4 more) ─────────────────────────────────────────────────────────
INSERT INTO public.research_reports
  (id, title, slug, abstract, department_id, cohort, academic_year, author_names, advisor_name,
   program, faculty, subject, keywords, is_published, status, published_at, view_count, download_count, created_at)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa7001', 'Peer Tutoring and Mathematics Achievement in Grade 5', 'peer-tutoring-mathematics-grade-5',
   'A quasi-experimental study of cross-age peer tutoring in four primary schools over one term. Pupils tutored by Grade 6 peers improved their end-of-term mathematics scores by 11 percentage points against a matched comparison group, with no loss of instructional time for the tutors.',
   '11111111-1111-4111-8111-1111111111d1', 'Cohort 2024', '2024-2025', 'Keo Malis', 'Dr. Meas Sokhom',
   'b_ed_12_4', 'primary', 'math', '{peer-tutoring,mathematics,primary}', true, 'published', '2025-06-10', 640, 120, now() - interval '2 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa7002', 'Mother-Tongue Reading Materials and Early Literacy', 'mother-tongue-reading-early-literacy',
   'This study compares letter-sound knowledge among Grade 1 pupils whose classrooms received decodable Khmer readers with those that did not. Access to decodable books was associated with faster gains in the first ten weeks of school, narrowing after week twenty.',
   '11111111-1111-4111-8111-1111111111d1', 'Cohort 2023', '2023-2024', 'Heng Rithy, Sok Dara', 'Dr. Ly Vanna',
   'b_ed_12_4', 'primary', NULL, '{literacy,khmer,decodable-books}', true, 'published', '2024-12-02', 910, 205, now() - interval '7 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa7003', 'ឥទ្ធិពលនៃការប្រើប្រាស់ទូរស័ព្ទដៃលើការសិក្សារបស់គរុសិស្ស', 'smartphone-use-trainee-study-km',
   'ការស្រាវជ្រាវនេះសិក្សាពីរបៀបដែលគរុសិស្សប្រើប្រាស់ទូរស័ព្ទដៃសម្រាប់ការសិក្សា និងការកម្សាន្ត ព្រមទាំងទំនាក់ទំនងរវាងទម្លាប់ទាំងនេះ និងលទ្ធផលសិក្សា។',
   '11111111-1111-4111-8111-1111111111d3', 'Cohort 2024', '2024-2025', 'សុខ ចាន់ធី', 'Dr. Meas Sokhom',
   'bachelor_plus_1', NULL, NULL, '{smartphone,study-habits,trainees}', true, 'published', '2025-04-22', 520, 98, now() - interval '12 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa7004', 'Inquiry-Based Science in Lower Secondary Schools', 'inquiry-based-science-lower-secondary',
   'Classroom observations in twelve lower secondary schools found inquiry lessons were planned far more often than taught. Time pressure and exam coverage were the reasons teachers gave; the study proposes a 20-minute inquiry routine that fits a standard lesson.',
   '11111111-1111-4111-8111-1111111111d2', 'Cohort 2022', '2022-2023', 'Keo Malis, Pich Chanthou', 'Dr. Ly Vanna',
   'b_ed_12_4', 'lower_secondary', 'science', '{inquiry,science,observation}', true, 'published', '2023-09-18', 1180, 260, now() - interval '20 days')
ON CONFLICT (id) DO NOTHING;

-- ── Posts (3 more, published) ───────────────────────────────────────────────
INSERT INTO public.posts
  (id, title, slug, excerpt, content, category, tags, author_id, is_published, status, pinned, featured, publish_at)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa9001', 'Thesis Writing Workshop for Cohort 2025', 'thesis-writing-workshop-2025',
   'A two-day workshop on structuring a thesis, searching the literature and citing in APA 7.',
   E'## Thesis writing workshop\n\nThe library runs a **two-day workshop** for final-year trainees.\n\n- Day 1: choosing a question, finding sources\n- Day 2: structure, citation and the viva\n\nRegister at the circulation desk.',
   'Event', '{thesis,workshop,research}', '22222222-2222-2222-2222-222222222222', true, 'published', false, false, now() - interval '1 day'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa9002', '120 New Titles on the Shelves', 'new-titles-on-the-shelves',
   'New textbooks, teacher guides and Khmer literature have been catalogued and are ready to borrow.',
   E'## New arrivals\n\nThis month the library catalogued **120 titles**, including the new Grade 4–6 textbooks and twenty Khmer folktale collections.\n\nThey are shelved in the front display case.',
   'Announcement', '{new-arrivals,collection}', '22222222-2222-2222-2222-222222222222', true, 'published', false, false, now() - interval '4 days'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa9003', 'Reading Week: Stories Across Cambodia', 'reading-week-stories-across-cambodia',
   'A week of read-alouds, a book swap and a story-writing contest for trainee teachers.',
   E'## Reading week\n\nJoin us for daily read-alouds at 12:00, a **book swap** on Wednesday and a story-writing contest judged by the Khmer department.',
   'Event', '{reading,events,khmer}', '22222222-2222-2222-2222-222222222222', true, 'published', false, false, now() - interval '9 days')
ON CONFLICT (id) DO NOTHING;

-- ── Physical catalogue (5 more records) ─────────────────────────────────────
INSERT INTO public.catalog_books
  (id, title, slug, author, isbn, description, cover_color, year, language, category,
   department, shelf_location, accession_number, copies_total, copies_available, is_active, keywords, publisher)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5001', 'A History of Education in Cambodia', 'history-of-education-in-cambodia',
   'Sok Dara', NULL, 'From pagoda schools to the present system: a reference history for trainee teachers.',
   '#1e3a8a', 2018, 'English', 'Education', 'Educational Research', 'Shelf A-4', 'PTEC-2018-0203', 3, 2, true, '{history,education,cambodia}', 'PTEC Press'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5002', 'វចនានុក្រមខ្មែរ', 'khmer-dictionary',
   'ជួន ណាត', NULL, 'វចនានុក្រមខ្មែរ សម្រាប់ការប្រើប្រាស់ក្នុងបណ្ណាល័យ។',
   '#7c2d12', 2017, 'Khmer', 'Khmer Literature', 'Lower Secondary Education', 'Reference R-1', 'PTEC-2017-0011', 2, 2, true, '{dictionary,khmer,reference}', 'Buddhist Institute'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5003', 'Oxford Picture Dictionary', 'oxford-picture-dictionary',
   'Jayme Adelson-Goldstein', NULL, 'A picture dictionary for English learners, organised by topic.',
   '#1d4ed8', 2016, 'English', 'English', 'Primary Education', 'Shelf D-1', 'PTEC-2016-0320', 6, 5, true, '{english,dictionary,vocabulary}', 'Oxford University Press'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5004', 'Biology for Lower Secondary', 'biology-for-lower-secondary',
   'Keo Malis', NULL, 'Cells, plants, the human body and ecosystems, with practical activities.',
   '#065f46', 2020, 'English', 'Science', 'Lower Secondary Education', 'Shelf E-2', 'PTEC-2020-0145', 4, 3, true, '{biology,science}', 'PTEC Press'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5005', 'Research Methods in Education', 'research-methods-in-education',
   'Louis Cohen, Lawrence Manion, Keith Morrison', NULL, 'The standard reference on educational research design, data collection and analysis.',
   '#312e81', 2018, 'English', 'Education', 'Educational Research', 'Shelf C-1', 'PTEC-2018-0410', 5, 1, true, '{research,methods}', 'Routledge')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.catalog_copies
  (id, catalog_book_id, status, barcode, call_number, holding_library, shelf_location)
VALUES
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaa5c011', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5001', 'available', 'BC-900000011', '370.9596 SOK', 'PTEC Main Library', 'Shelf A-4'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaa5c021', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5002', 'available', 'BC-900000021', '495.932 CHU', 'PTEC Main Library', 'Reference R-1'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaa5c031', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5003', 'available', 'BC-900000031', '423.17 ADE',   'PTEC Main Library', 'Shelf D-1'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaa5c041', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5004', 'available', 'BC-900000041', '570 KEO',      'PTEC Main Library', 'Shelf E-2'),
  ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaa5c051', 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaa5005', 'on_loan',   'BC-900000051', '370.72 COH',   'PTEC Main Library', 'Shelf C-1')
ON CONFLICT (id) DO NOTHING;

COMMIT;
