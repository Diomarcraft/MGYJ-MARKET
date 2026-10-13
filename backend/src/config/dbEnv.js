// Los hostings entregan los datos de MySQL con otros nombres:
//   Railway:  MYSQL_URL  o  MYSQLHOST, MYSQLPORT, MYSQLUSER, MYSQLPASSWORD, MYSQLDATABASE
//   otros:    DATABASE_URL = mysql://usuario:clave@host:puerto/base
// Aquí se traducen a DB_HOST, DB_PORT, DB_USER, DB_PASSWORD y DB_NAME,
// que es lo que usa la app. Lo que ya esté definido como DB_* manda.
function applyDbEnv(env = process.env) {
  const url = env.MYSQL_URL || env.DATABASE_URL || "";
  if (url && /^mysql:\/\//i.test(url)) {
    try {
      const u = new URL(url);
      env.DB_HOST ||= u.hostname;
      env.DB_PORT ||= u.port || "3306";
      env.DB_USER ||= decodeURIComponent(u.username);
      env.DB_PASSWORD ||= decodeURIComponent(u.password);
      env.DB_NAME ||= decodeURIComponent(u.pathname.replace(/^\//, ""));
    } catch {
      console.error("⚠️  MYSQL_URL / DATABASE_URL no tiene un formato válido.");
    }
  }
  env.DB_HOST ||= env.MYSQLHOST || "";
  env.DB_PORT ||= env.MYSQLPORT || "";
  env.DB_USER ||= env.MYSQLUSER || "";
  env.DB_PASSWORD ||= env.MYSQLPASSWORD || "";
  env.DB_NAME ||= env.MYSQLDATABASE || "";
  // Quita los vacíos para que rijan los valores por defecto de siempre.
  for (const k of ["DB_HOST", "DB_PORT", "DB_USER", "DB_PASSWORD", "DB_NAME"]) {
    if (env[k] === "") delete env[k];
  }
  return env;
}

applyDbEnv();

module.exports = { applyDbEnv };
