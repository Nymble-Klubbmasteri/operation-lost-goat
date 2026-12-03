// Make the test build independent of Google Fonts availability.
module.exports = {
  'https://fonts.googleapis.com/css2?family=Inter:wght@100..900&display=swap':
    "@font-face { font-family: 'Inter'; font-weight: 100 900; src: local('Inter'); }",
  'https://fonts.googleapis.com/css2?family=Lusitana:wght@400;700&display=swap':
    "@font-face { font-family: 'Lusitana'; font-weight: 400; src: local('Lusitana'); }",
};
