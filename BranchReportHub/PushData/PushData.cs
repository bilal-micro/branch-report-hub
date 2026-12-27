using FireSharp.Config;
using FireSharp.Response;
using FireSharp.Interfaces;
using System.Windows;
using System.Data;
using System.Collections.Generic;
using BranchReportHub.Security;

namespace BranchReportHub.pushData
{
    internal class PushData
    {
        string user;
        string pass;

        public PushData(string user, string pass)
        {
            this.user = user;
            this.pass = pass;
        }

        public void Upload()
        {
            string authSecret = AppConfig.FirebaseAuthSecret;
            string basePath = AppConfig.FirebaseBasePath;
            try
            {
                IFirebaseConfig fcon = new FirebaseConfig()
                {
                    AuthSecret = authSecret,
                    BasePath = basePath
                };
                Account account = new Account(user, PasswordHasher.Hash(pass));
                IFirebaseClient client = new FireSharp.FirebaseClient(fcon);
                client.Set("Accounts/"+account.Name, account);
                client.Set("Labs/"+account.Name,"");
            }
            catch { MessageBox.Show("Check Your Internt Connection ...."); }

        }
    }
}
