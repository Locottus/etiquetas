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
            this.label1 = new System.Windows.Forms.Label();
            this.ejecucionManual = new System.Windows.Forms.Button();
            this.errorTextBox = new System.Windows.Forms.TextBox();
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
            // label1
            // 
            this.label1.AutoSize = true;
            this.label1.Location = new System.Drawing.Point(24, 102);
            this.label1.Name = "label1";
            this.label1.Size = new System.Drawing.Size(113, 16);
            this.label1.TabIndex = 2;
            this.label1.Text = "Ejecucion Manual";
            // 
            // ejecucionManual
            // 
            this.ejecucionManual.Location = new System.Drawing.Point(252, 86);
            this.ejecucionManual.Name = "ejecucionManual";
            this.ejecucionManual.Size = new System.Drawing.Size(90, 49);
            this.ejecucionManual.TabIndex = 3;
            this.ejecucionManual.Text = "Ejecutar";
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
            this.errorTextBox.TabIndex = 4;
            // 
            // Form1
            // 
            this.AutoScaleDimensions = new System.Drawing.SizeF(8F, 16F);
            this.AutoScaleMode = System.Windows.Forms.AutoScaleMode.Font;
            this.ClientSize = new System.Drawing.Size(800, 450);
            this.Controls.Add(this.errorTextBox);
            this.Controls.Add(this.ejecucionManual);
            this.Controls.Add(this.label1);
            this.Controls.Add(this.dtpHoraEjecucion);
            this.Controls.Add(this.lblHoraEjecucion);
            this.Name = "Form1";
            this.Text = "Damas Servicio de Actualizacion de Productos";
            this.FormClosing += new System.Windows.Forms.FormClosingEventHandler(this.Form1_FormClosing);
            this.Load += new System.EventHandler(this.Form1_Load);
            this.ResumeLayout(false);
            this.PerformLayout();

        }

        #endregion

        private System.Windows.Forms.Timer timer1;
        private System.Windows.Forms.Label lblHoraEjecucion;
        private System.Windows.Forms.DateTimePicker dtpHoraEjecucion;
        private System.Windows.Forms.Label label1;
        private System.Windows.Forms.Button ejecucionManual;
        private System.Windows.Forms.TextBox errorTextBox;
    }
}

