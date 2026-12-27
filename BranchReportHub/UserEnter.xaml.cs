using System;
using System.Collections.Generic;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Data;
using System.Windows.Documents;
using System.Windows.Input;
using System.Windows.Media;
using System.Windows.Media.Imaging;
using System.Windows.Shapes;
using BranchReportHub.Download;
using BranchReportHub.pushData;
using BranchReportHub.Security;

namespace BranchReportHub
{
    /// <summary>
    /// Interaction logic for UserEnter.xaml
    /// </summary>
    public partial class UserEnter : Window
    {
        public UserEnter()
        {
            InitializeComponent();
        }

        private void signIn(object sender, RoutedEventArgs e)
        {
            string username = User.Text.Trim();
            string password = Pass.Password.Trim();
            if (username == "" || password == "")
            {
                MessageBox.Show("Enter Account Details ");
                return;
            }

            string adminUsername;
            string adminPassword;
            if (AppConfig.TryGetAdminCredentials(out adminUsername, out adminPassword) &&
                username == adminUsername && PasswordHasher.Verify(password, adminPassword))
            {
                MainWindow mainWindow = new MainWindow("Admin");
                mainWindow.Show();
                this.Close();
                return;
            }

            getDataAccounts getDataAccounts = new getDataAccounts();
            List<string> LabsName = getDataAccounts.Get();
            foreach (string item in LabsName)
            {
                if (item.Trim() == username)
                {
                    Account accountDetails = getDataAccounts.getAccountData(item);
                    if (accountDetails != null &&
                        accountDetails.Name == username &&
                        PasswordHasher.Verify(password, accountDetails.Password))
                    {
                        if (PasswordHasher.NeedsRehash(accountDetails.Password))
                        {
                            new PushData(accountDetails.Name, password).Upload();
                        }
                        MainWindow mainWindow = new MainWindow(accountDetails.Name);
                        mainWindow.Show();
                        this.Close();
                        return;
                    }
                }
            }
        }
    }
}
