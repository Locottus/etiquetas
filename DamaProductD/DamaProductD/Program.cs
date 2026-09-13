using System;
using System.Collections.Generic;
using System.Linq;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DamaProductD
{
    internal static class Program
    {
        /// <summary>
        /// The main entry point for the application.
        /// </summary>
        [STAThread]
        static void Main()
        {
            using (var singleInstanceMutex = new Mutex(true, "Global\\DamaProductD.SingleInstance", out var createdNew))
            {
                if (!createdNew)
                {
                    MessageBox.Show(
                        "DamaProductD ya está ejecutándose. La ejecución existente continuará controlando el timer.",
                        "Aplicación ya iniciada",
                        MessageBoxButtons.OK,
                        MessageBoxIcon.Information);
                    return;
                }

                RunApplication();
            }
        }

        private static void RunApplication()
        {
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new Form1());
        }
    }
}
