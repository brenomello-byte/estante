// Configuração da Estante de CDs.
// CLIENT_ID: código do app criado em developer.spotify.com/dashboard (não é segredo).
var CONFIG = {
  CLIENT_ID: 'b5fc56cda8964d06988adf0bee4ea465',
  SCOPES: [
    'user-library-read',
    'user-read-playback-state',
    'user-modify-playback-state',
    'user-read-currently-playing'
  ].join(' ')
};
