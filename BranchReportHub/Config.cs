using System;
using System.Configuration;
using System.IO;

namespace BranchReportHub
{
    internal static class AppConfig
    {
        public static string Get(string key, string defaultValue = null)
        {
            string value = Environment.GetEnvironmentVariable(key);
            if (string.IsNullOrWhiteSpace(value))
            {
                value = ConfigurationManager.AppSettings[key];
            }
            if (string.IsNullOrWhiteSpace(value))
            {
                if (defaultValue != null)
                {
                    return defaultValue;
                }
                throw new InvalidOperationException(
                    "Missing required configuration value '" + key +
                    "'. Set it in App.config <appSettings> or as an environment variable.");
            }
            return value.Trim();
        }

        public static string FirebaseAuthSecret
        {
            get { return Get("FIREBASE_AUTH_SECRET"); }
        }

        public static string FirebaseBasePath
        {
            get { return Get("FIREBASE_DB_URL"); }
        }

        public static string FirebaseStorageBucket
        {
            get { return Get("FIREBASE_STORAGE_BUCKET"); }
        }

        public static string GoogleDriveCredentialsPath
        {
            get { return Get("GOOGLE_DRIVE_CREDENTIALS_PATH", "./APIDrive.json"); }
        }

        public static string GoogleGmailCredentialsPath
        {
            get { return Get("GOOGLE_GMAIL_CREDENTIALS_PATH", "./APIGmail.json"); }
        }

        public static string GoogleAppName
        {
            get { return Get("GOOGLE_APP_NAME", "BranchReportHub"); }
        }

        public static string GoogleTokenStoreDir
        {
            get { return Get("GOOGLE_TOKEN_STORE_DIR", ".credentials"); }
        }

        public static string GetTokenStorePath(string tokenFileName)
        {
            string personal = Environment.GetFolderPath(Environment.SpecialFolder.Personal);
            return Path.Combine(personal, GoogleTokenStoreDir, tokenFileName);
        }

        public static bool TryGetAdminCredentials(out string username, out string password)
        {
            username = Get("ADMIN_USERNAME", "Admin");
            password = null;

            string configured = Environment.GetEnvironmentVariable("ADMIN_PASSWORD");
            if (string.IsNullOrWhiteSpace(configured))
            {
                configured = ConfigurationManager.AppSettings["ADMIN_PASSWORD"];
            }
            if (string.IsNullOrWhiteSpace(configured))
            {
                return false;
            }

            password = configured.Trim();
            return true;
        }
    }
}
