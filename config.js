// Configuração da Estante de CDs.
// CLIENT_ID: código do app criado em developer.spotify.com/dashboard (não é segredo).
var CONFIG = {
  CLIENT_ID: '',
  SCOPES: [
    'user-library-read',
    'user-read-playback-state',
    'user-modify-playback-state',
    'user-read-currently-playing'
  ].join(' ')
};
