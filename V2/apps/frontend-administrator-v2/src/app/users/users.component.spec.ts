import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { UsersComponent } from './users.component';
import { V2AuthService } from '../auth/v2-auth.service';

describe('UsersComponent', () => {
  let http: HttpTestingController;
  const auth = { user: () => ({ id: 'admin-id' }), logout: vi.fn() };

  beforeEach(async () => {
    auth.logout.mockReset();
    await TestBed.configureTestingModule({
      imports: [UsersComponent],
      providers: [provideHttpClient(), provideHttpClientTesting(), { provide: V2AuthService, useValue: auth }]
    }).compileComponents();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => http.verify());

  async function createComponent() {
    const fixture = TestBed.createComponent(UsersComponent);
    http.expectOne('/api/v2/admin/users?offset=0').flush({ users: [], hasMore: false });
    http.expectOne('/api/v2/admin/users/companies').flush({ companies: [{ id: 'company-id', name: 'Company' }] });
    await fixture.whenStable();
    return fixture;
  }

  it('loads users and active companies and creates a customer without leaking confirmation', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    component.createForm.setValue({
      email: 'customer@example.com', displayName: 'Customer', role: 'customer', companyId: 'company-id',
      newPassword: 'long-password-123', confirmation: 'long-password-123'
    });
    const pending = component.createUser();
    const request = http.expectOne('/api/v2/admin/users');
    expect(request.request.method).toBe('POST');
    expect(request.request.body).toEqual({
      email: 'customer@example.com', displayName: 'Customer', role: 'customer',
      companyId: 'company-id', password: 'long-password-123'
    });
    request.flush({ user: { id: 'new-id' } });
    await fixture.whenStable();
    http.expectOne('/api/v2/admin/users?offset=0').flush({ users: [], hasMore: false });
    http.expectOne('/api/v2/admin/users/companies').flush({ companies: [] });
    await pending;
    expect(component.createForm.controls.newPassword.value).toBe('');
    expect(component.message()).toBeTruthy();
  });

  it('does not submit missing company, mismatched passwords or oversized UTF-8 passwords', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    component.createForm.patchValue({
      email: 'customer@example.com', displayName: 'Customer', newPassword: 'valid-password-123', confirmation: 'valid-password-123'
    });
    await component.createUser();
    expect(component.error()).toBeTruthy();
    component.ownForm.setValue({ currentPassword: 'old-password-123', newPassword: 'valid-password-123', confirmation: 'different-password' });
    expect(component.ownForm.invalid).toBe(true);
    await component.changePassword(true);
    component.ownForm.patchValue({ newPassword: 'é'.repeat(37), confirmation: 'é'.repeat(37) });
    expect(component.ownForm.invalid).toBe(true);
    http.expectNone('/api/v2/auth/password');
  });

  it('changes own password and signs out only on success', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    component.ownForm.setValue({
      currentPassword: 'old-password-123', newPassword: 'new-password-123', confirmation: 'new-password-123'
    });
    let pending = component.changePassword(true);
    http.expectOne('/api/v2/auth/password').flush({ title: 'Current password incorrect' }, { status: 400, statusText: 'Bad Request' });
    await pending;
    expect(auth.logout).not.toHaveBeenCalled();
    expect(component.error()).toBe('Current password incorrect');
    pending = component.changePassword(true);
    const request = http.expectOne('/api/v2/auth/password');
    expect(request.request.method).toBe('PATCH');
    expect(request.request.body).toEqual({ currentPassword: 'old-password-123', newPassword: 'new-password-123' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    expect(auth.logout).toHaveBeenCalledOnce();
    expect(component.ownForm.controls.newPassword.value).toBe('');
  });

  it('resets another user without signing out the administrator', async () => {
    const fixture = await createComponent();
    const component = fixture.componentInstance;
    component.selectUser({ id: 'other-id', email: 'other@example.com', displayName: 'Other', role: 'customer', companyId: 'company-id', companyName: 'Company', active: true });
    component.resetForm.patchValue({ newPassword: 'new-password-123', confirmation: 'new-password-123' });
    const pending = component.changePassword(false);
    const request = http.expectOne('/api/v2/admin/users/other-id/password');
    expect(request.request.body).toEqual({ newPassword: 'new-password-123' });
    request.flush(null, { status: 204, statusText: 'No Content' });
    await pending;
    expect(auth.logout).not.toHaveBeenCalled();
    expect(component.selectedUser()).toBeNull();
  });
});
