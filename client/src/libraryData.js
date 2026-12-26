const rackSeeds = [
  ['primary', 'Primary Education', 'Class 1-5 learning books and activities.', [
    'Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Mathematics',
    'English', 'Hindi', 'Environmental Studies (EVS)', 'General Knowledge',
    'Story Books', 'Drawing and Activity Books',
  ]],
  ['secondary', 'Secondary Education', 'Class 6-10 textbooks, references, and board preparation.', [
    'Class 6', 'Class 7', 'Class 8', 'Class 9', 'Class 10', 'Mathematics',
    'Science', 'Social Science', 'English', 'Hindi', 'Computer Science',
    'Reference Books', 'NCERT and Board Exam Books',
  ]],
  ['higher-secondary', 'Higher Secondary Education', 'Class 11-12 books across science, commerce, and humanities.', [
    'Science Stream (PCM)', 'Science Stream (PCB)', 'Commerce Stream',
    'Arts and Humanities Stream', 'Mathematics', 'Physics', 'Chemistry',
    'Biology', 'Accountancy', 'Economics', 'Business Studies', 'History',
    'Political Science', 'Geography',
  ]],
  ['college', 'College and University', 'Year-wise and semester-wise books across degree programs.', [
    '1st Year - Semester 1', '1st Year - Semester 2', '2nd Year - Semester 3',
    '2nd Year - Semester 4', '3rd Year - Semester 5', '3rd Year - Semester 6',
    '4th Year - Semester 7', '4th Year - Semester 8',
    'Computer Science and Engineering', 'Artificial Intelligence and Machine Learning',
    'Mechanical Engineering', 'Civil Engineering', 'Electrical Engineering',
    'Electronics and Communication', 'BBA and MBA', 'BCA and MCA', 'BA, BSc and BCom',
  ]],
  ['competitive', 'Competitive Examinations', 'Preparation for entrance and government examinations.', [
    'UPSC', 'SSC', 'Railway', 'Banking', 'GATE', 'JEE', 'NEET', 'CAT',
    'Government Job Exams', 'General Knowledge and Current Affairs',
  ]],
  ['technology', 'Programming and Technology', 'Programming, software, data, and security books.', [
    'Python', 'Java', 'C and C++', 'JavaScript', 'HTML and CSS', 'React.js',
    'Node.js', 'Database and SQL', 'Data Structures and Algorithms',
    'Artificial Intelligence', 'Machine Learning', 'Deep Learning',
    'Cyber Security', 'Web Development',
  ]],
  ['literature', 'Fiction and Literature', 'Novels, poetry, stories, and literary works.', [
    'Novels', 'Hindi Literature', 'English Literature', 'Poetry', 'Short Stories',
    'Comics and Graphic Novels', 'Mystery and Thriller', 'Romance',
    'Science Fiction', 'Biographies and Autobiographies',
  ]],
  ['personal-development', 'General Knowledge and Personal Development', 'Knowledge, wellbeing, business, and personal growth.', [
    'Self-Help Books', 'Motivational Books', 'History', 'Philosophy', 'Psychology',
    'Business and Finance', 'Entrepreneurship', 'Communication Skills',
    'Personality Development',
  ]],
];

export const DEMO_RACKS = rackSeeds.map(([code, name, description, shelfNames], index) => ({
  id: index + 1,
  code,
  name,
  description,
  shelves: shelfNames.map((shelfName, shelfIndex) => ({
    id: `${code}-${shelfIndex + 1}`,
    code: `${code}-${shelfIndex + 1}`,
    name: shelfName,
    book_count: 0,
  })),
}));

const categoryNames = [
  'Fiction', 'Science', 'History', 'Story', 'Biography', 'Poetry', 'Philosophy',
  'Mystery', 'Adventure', 'Fantasy', 'Romance', 'Drama', 'Children\'s Books',
  'Horror', 'Science Fiction', 'Self-Help', 'Religion', 'Education', 'Classics',
  'Memoir', 'Short Stories', 'Mathematics', 'English', 'Hindi',
  'Environmental Studies (EVS)', 'General Knowledge', 'Drawing and Activity Books',
  'Social Science', 'Computer Science', 'Reference Books',
  'NCERT and Board Exam Books', 'Science Stream (PCM)', 'Science Stream (PCB)',
  'Commerce Stream', 'Arts and Humanities Stream', 'Physics', 'Chemistry', 'Biology',
  'Accountancy', 'Economics', 'Business Studies', 'Political Science', 'Geography',
  'UPSC', 'SSC', 'Railway', 'Banking', 'GATE', 'JEE', 'NEET', 'CAT',
  'Government Job Exams', 'Current Affairs', 'Python', 'Java', 'C and C++',
  'JavaScript', 'HTML and CSS', 'React.js', 'Node.js', 'Database and SQL',
  'Data Structures and Algorithms', 'Artificial Intelligence', 'Machine Learning',
  'Deep Learning', 'Cyber Security', 'Web Development',
  'Computer Science and Engineering', 'Artificial Intelligence and Machine Learning',
  'Mechanical Engineering', 'Civil Engineering', 'Electrical Engineering',
  'Electronics and Communication', 'BBA and MBA', 'BCA and MCA', 'BA, BSc and BCom',
  'Novels', 'Hindi Literature', 'English Literature', 'Comics and Graphic Novels',
  'Mystery and Thriller', 'Biographies and Autobiographies', 'Motivational Books',
  'Self-Help Books', 'Psychology', 'Business and Finance', 'Entrepreneurship',
  'Communication Skills', 'Personality Development',
];

export const DEMO_CATEGORIES = [...new Set(categoryNames)]
  .map((name, index) => ({ id: index + 1, name }));

export const EDUCATION_LEVELS = [
  'Primary Education',
  'Secondary Education',
  'Higher Secondary Education',
  'College and University',
  'Competitive Examinations',
  'Programming and Technology',
  'Fiction and Literature',
  'General Knowledge and Personal Development',
];
