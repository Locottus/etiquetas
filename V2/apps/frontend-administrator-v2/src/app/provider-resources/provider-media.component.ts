import { Component, DestroyRef, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { ProviderMedia, ProviderResourcesService } from '../core/provider-resources.service';
import { ProviderResourceScope } from './provider-resource-scope';
import { ProviderResourceList } from './provider-resource-list';
import { ProviderResourceSelectorComponent } from './provider-resource-selector.component';

@Component({
  selector: 'app-provider-media',
  imports: [ProviderResourceSelectorComponent, ReactiveFormsModule],
  providers: [ProviderResourceScope],
  templateUrl: './provider-media.component.html',
  styleUrl: './provider-resources.css'
})
export class ProviderMediaComponent {
  readonly scope = inject(ProviderResourceScope);
  private readonly api = inject(ProviderResourcesService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly fileInput = viewChild<ElementRef<HTMLInputElement>>('fileInput');
  readonly list = new ProviderResourceList<ProviderMedia>(async () => (await this.api.media(this.scope.companyId(), this.scope.storeId(), this.scope.connectionId())).media);
  readonly file = signal<File | null>(null);
  readonly fileError = signal<string | null>(null);
  readonly form = new FormGroup({
    barCode: new FormControl('', { nonNullable: true, validators: [Validators.required, Validators.pattern(/^[A-Za-z0-9._:-]{1,80}$/)] }),
    picNum: new FormControl<number | null>(null, [Validators.min(1), Validators.max(10), Validators.pattern(/^\d+$/)])
  });

  constructor() {
    effect(() => {
      this.scope.storeId();
      untracked(() => { this.clearFile(); this.form.reset(); });
    });
    this.destroyRef.onDestroy(() => this.file.set(null));
  }

  chooseFile(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.setFile(input.files?.[0] ?? null);
    if (!this.file()) input.value = '';
  }

  setFile(file: File | null): void {
    if (this.scope.busy()) return;
    this.file.set(null);
    this.fileError.set(null);
    if (!file) return;
    if (!['image/png', 'image/jpeg'].includes(file.type)) {
      this.fileError.set('Formato no permitido. Usa PNG o JPEG.');
    } else if (file.size > 512 * 1024) {
      this.fileError.set('La imagen supera el máximo de 512 KB.');
    } else if (file.size === 0) {
      this.fileError.set('La imagen está vacía.');
    } else { this.file.set(file); }
  }

  upload(): Promise<void> {
    if (this.scope.busy() || !this.scope.storeId()) return Promise.resolve();
    this.form.markAllAsTouched();
    if (this.form.invalid || !this.file()) return Promise.resolve();
    const file = this.file()!;
    const value = this.form.getRawValue();
    const storeId = this.scope.storeId();
    return this.scope.run(async () => {
      this.list.message.set(null);
      try {
        const dataBase64 = await this.readBase64(file);
        if (this.destroyRef.destroyed) return;
        const result = await this.api.uploadImage(this.scope.companyId(), this.scope.connectionId(), {
          storeId, barCode: value.barCode, ...(value.picNum === null ? {} : { picNum: value.picNum }), contentType: file.type, dataBase64
        });
        this.list.message.set(`Imagen guardada (${result.sizeBytes} bytes).`);
        this.form.reset();
        await this.list.fetchRows();
      } finally { this.clearFile(); }
    });
  }

  private readBase64(file: File): Promise<string> {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result;
        if (typeof result !== 'string' || !result.includes(',')) reject(new Error('Invalid image data'));
        else resolve(result.slice(result.indexOf(',') + 1));
      };
      reader.onerror = () => reject(new Error('Image read failed'));
      reader.onabort = () => reject(new Error('Image read cancelled'));
      reader.readAsDataURL(file);
    });
  }

  private clearFile(): void {
    this.file.set(null);
    this.fileError.set(null);
    const input = this.fileInput()?.nativeElement;
    if (input) input.value = '';
  }
}
