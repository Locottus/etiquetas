namespace DamaProductD
{
    partial class Form1
    {
        /// <summary>
        /// Required designer variable.
        /// </summary>
        private System.ComponentModel.IContainer components = null;

        /// <summary>
        /// Clean up any resources being used.
        /// </summary>
        /// <param name="disposing">true if managed resources should be disposed; otherwise, false.</param>
        protected override void Dispose(bool disposing)
        {
            if (disposing && (components != null))
            {
                components.Dispose();
            }
            base.Dispose(disposing);
        }

        #region Windows Form Designer generated code

        /// <summary>
        /// Required method for Designer support - do not modify
        /// the contents of this method with the code editor.
        /// </summary>
        private void InitializeComponent()
        {
            this.components = new System.ComponentModel.Container();
            this.timer1 = new System.Windows.Forms.Timer(this.components);
            this.lblHoraEjecucion = new System.Windows.Forms.Label();
            this.dtpHoraEjecucion = new System.Windows.Forms.DateTimePicker();
            this.ejecucionManual = new System.Windows.Forms.Button();
            this.errorTextBox = new System.Windows.Forms.TextBox();
            this.label3 = new System.Windows.Forms.Label();
            this.actualizarUsrPwd = new System.Windows.Forms.Button();
            this.label2 = new System.Windows.Forms.Label();
            this.FAST_PRICE_USER = new System.Windows.Forms.TextBox();
            this.contextMenuStrip1 = new System.Windows.Forms.ContextMenuStrip(this.components);
            this.FAST_PRICE_PASSWORD = new System.Windows.Forms.TextBox();
            this.probarConexion = new System.Windows.Forms.Button();
            this.SuspendLayout();
            // 
            // timer1
            // 
            this.timer1.Interval = 60000;
            this.timer1.Tick += new System.EventHandler(this.timer1_Tick);
            // 
            // lblHoraEjecucion
            // 
            this.lblHoraEjecucion.AutoSize = true;
            this.lblHoraEjecucion.Location = new System.Drawing.Point(24, 22);
            this.lblHoraEjecucion.Name = "lblHoraEjecucion";
            this.lblHoraEjecucion.Size = new System.Drawing.Size(213, 16);
            this.lblHoraEjecucion.TabIndex = 0;
            this.lblHoraEjecucion.Text = "Hora de ejecución diaria (HH:mm):";
            // 
            // dtpHoraEjecucion
            // 
            this.dtpHoraEjecucion.CustomFormat = "HH:mm";
            this.dtpHoraEjecucion.Format = System.Windows.Forms.DateTimePickerFormat.Custom;
            this.dtpHoraEjecucion.Location = new System.Drawing.Point(252, 17);
            this.dtpHoraEjecucion.Name = "dtpHoraEjecucion";
            this.dtpHoraEjecucion.ShowUpDown = true;
            this.dtpHoraEjecucion.Size = new System.Drawing.Size(90, 22);
            this.dtpHoraEjecucion.TabIndex = 1;
            this.dtpHoraEjecucion.ValueChanged += new System.EventHandler(this.dtpHoraEjecucion_ValueChanged);
            // 
            // ejecucionManual
            // 
            this.ejecucionManual.Location = new System.Drawing.Point(27, 86);
            this.ejecucionManual.Name = "ejecucionManual";
            this.ejecucionManual.Size = new System.Drawing.Size(315, 49);
            this.ejecucionManual.TabIndex = 2;
            this.ejecucionManual.Text = "Ejecutar Manualmente";
            this.ejecucionManual.UseVisualStyleBackColor = true;
            this.ejecucionManual.Click += new System.EventHandler(this.ejecucionManual_Click);
            // 
            // errorTextBox
            // 
            this.errorTextBox.Location = new System.Drawing.Point(27, 156);
            this.errorTextBox.Multiline = true;
            this.errorTextBox.Name = "errorTextBox";
            this.errorTextBox.ReadOnly = true;
            this.errorTextBox.ScrollBars = System.Windows.Forms.ScrollBars.Vertical;
            this.errorTextBox.Size = new System.Drawing.Size(742, 269);
            this.errorTextBox.TabIndex = 6;
            // 
            // label3
            // 
            this.label3.AutoSize = true;
            this.label3.Location = new System.Drawing.Point(416, 51);
            this.label3.Name = "label3";
            this.label3.Size = new System.Drawing.Size(106, 16);
            this.label3.TabIndex = 6;
            this.label3.Text = "Clave Fast-Price";
            // 
            // actualizarUsrPwd
            // 
            this.actualizarUsrPwd.Location = new System.Drawing.Point(419, 86);
            this.actualizarUsrPwd.Name = "actualizarUsrPwd";
            this.actualizarUsrPwd.Size = new System.Drawing.Size(130, 49);
            this.actualizarUsrPwd.TabIndex = 5;
            this.actualizarUsrPwd.Text = "Actualizar";
            this.actualizarUsrPwd.UseVisualStyleBackColor = true;
            this.actualizarUsrPwd.Click += new System.EventHandler(this.actualizarUsrPwd_Click);
            // 
            // label2
            // 
            this.label2.AutoSize = true;
            this.label2.Location = new System.Drawing.Point(416, 17);
            this.label2.Name = "label2";
            this.label2.Size = new System.Drawing.Size(118, 16);
            this.label2.TabIndex = 8;
            this.label2.Text = "Usuario Fast-Price";
            this.label2.Click += new System.EventHandler(this.label2_Click);
            // 
            // FAST_PRICE_USER
            // 
            this.FAST_PRICE_USER.Location = new System.Drawing.Point(540, 17);
            this.FAST_PRICE_USER.Name = "FAST_PRICE_USER";
            this.FAST_PRICE_USER.Size = new System.Drawing.Size(229, 22);
            this.FAST_PRICE_USER.TabIndex = 3;
            // 
            // contextMenuStrip1
            // 
            this.contextMenuStrip1.ImageScalingSize = new System.Drawing.Size(20, 20);
            this.contextMenuStrip1.Name = "contextMenuStrip1";
            this.contextMenuStrip1.Size = new System.Drawing.Size(61, 4);
            // 
            // FAST_PRICE_PASSWORD
            // 
            this.FAST_PRICE_PASSWORD.Location = new System.Drawing.Point(540, 48);
            this.FAST_PRICE_PASSWORD.Name = "FAST_PRICE_PASSWORD";
            this.FAST_PRICE_PASSWORD.PasswordChar = '*';
            this.FAST_PRICE_PASSWORD.Size = new System.Drawing.Size(229, 22);
            this.FAST_PRICE_PASSWORD.TabIndex = 4;
            // 
            // probarConexion
            // 
            this.probarConexion.Location = new System.Drawing.Point(639, 86);
            this.probarConexion.Name = "probarConexion";
            this.probarConexion.Size = new System.Drawing.Size(130, 49);
            this.probarConexion.TabIndex = 10;
            this.probarConexion.Text = "Probar Conexion";
            this.probarConexion.UseVisualStyleBackColor = true;
            this.probarConexion.Click += new System.EventHandler(this.probarConexion_Click);
            // 
            // Form1
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(8F, 16F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(800, 450);
            this.Controls.Add(this.probarConexion);
            this.Controls.Add(this.FAST_PRICE_PASSWORD);
            this.Controls.Add(this.FAST_PRICE_USER);
            this.Controls.Add(this.label2);
            this.Controls.Add(this.actualizarUsrPwd);
            this.Controls.Add(this.label3);
            this.Controls.Add(this.errorTextBox);
            this.Controls.Add(this.ejecucionManual);
            this.Controls.Add(this.dtpHoraEjecucion);
            this.Controls.Add(this.lblHoraEjecucion);
            this.Name = "Form1";
            this.Text = "Fast-price Servicio de Actualizacion de Productos";
            this.FormClosing += new System.Windows.Forms.FormClosingEventHandler(this.Form1_FormClosing);
            this.Load += new System.EventHandler(this.Form1_Load);
            this.ResumeLayout(false);
            this.PerformLayout();

        }

        #endregion

        private System.Windows.Forms.Timer timer1;
        private System.Windows.Forms.Label lblHoraEjecucion;
        private System.Windows.Forms.DateTimePicker dtpHoraEjecucion;
        private System.Windows.Forms.Button ejecucionManual;
        private System.Windows.Forms.TextBox errorTextBox;
        private System.Windows.Forms.Label label3;
        private System.Windows.Forms.Button actualizarUsrPwd;
        private System.Windows.Forms.Label label2;
        private System.Windows.Forms.TextBox FAST_PRICE_USER;
        private System.Windows.Forms.ContextMenuStrip contextMenuStrip1;
        private System.Windows.Forms.TextBox FAST_PRICE_PASSWORD;
        private System.Windows.Forms.Button probarConexion;
    }
}

