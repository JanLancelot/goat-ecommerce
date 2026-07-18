import Keycloak from 'keycloak-js';

const keycloak = new Keycloak({
  url: 'http://localhost:8088',
  realm: 'driplock',
  clientId: 'driplock-frontend'
});

export const initKeycloak = (onAuthChange: () => void) => {
  keycloak.init({
    onLoad: 'check-sso',
    silentCheckSsoRedirectUri: window.location.origin + '/silent-check-sso.html',
    pkceMethod: 'S256'
  }).then(() => {
    onAuthChange();
  }).catch((err) => {
    console.error('Keycloak init failed:', err);
  });

  keycloak.onAuthSuccess = onAuthChange;
  keycloak.onAuthLogout = onAuthChange;
  keycloak.onTokenExpired = () => {
    keycloak.updateToken(30).then((refreshed) => {
      if (refreshed) {
        onAuthChange();
      }
    });
  };
};

export const login = () => {
  keycloak.login();
};

export const logout = () => {
  keycloak.logout({ redirectUri: window.location.origin });
};

export const getToken = () => {
  return keycloak.token;
};

export const getUserInfo = () => {
  if (!keycloak.tokenParsed) return null;
  return {
    userId: keycloak.tokenParsed.sub || '',
    email: (keycloak.tokenParsed as any).email || '',
    name: (keycloak.tokenParsed as any).name || keycloak.tokenParsed.preferred_username || 'Authenticated User',
    roles: keycloak.tokenParsed.realm_access?.roles || []
  };
};

export default keycloak;
