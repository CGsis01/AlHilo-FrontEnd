import { Component, OnDestroy, OnInit, CUSTOM_ELEMENTS_SCHEMA, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { catchError, firstValueFrom, of, Subject } from 'rxjs';
import { CommonModule } from '@angular/common';
import { FormGroup, FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterModule } from '@angular/router';
import { register as registerSwiperElements } from 'swiper/element/bundle';
import { takeUntil } from 'rxjs/operators';
import { UserUseCases } from '../../../domain/usecases/user.usecases';
import { RepairUseCases } from '../../../domain/usecases/repair.usecases';
import { RepairStatusUseCases } from '../../../domain/usecases/repair-status.usecases';
import { Repair, RepairStatusEnum } from '../../../core/models/repair.model';
import { RepairStatus } from '@core/models/repair-status.model';
import { PaymentTypeUseCases } from '@domain/usecases/payment-type.usecases';
import { PaymentType } from '@core/models/payment-type.model';
import { PaymentUseCases } from '../../../domain/usecases/payment.usecases';
import { AuthService } from '../../../core/services/auth.service';
import { RepairRealtimeService } from '../../../core/services/repair-realtime.service';
import { User, UserRole, UserRoleCode } from '../../../core/models/user.model';
import { repairImpressionTicket } from '../../../shared/utils/repairImpressionTicket.utils';
import { WhatsappApiService } from '../../../core/services/whatsapp-api.service';
import { ToastService } from '../../../core/services/toast.service';
import { forkJoin } from 'rxjs';
import { RepairComment } from '@core/models/repair-comment.model';
import { getStoredUserId } from '../../../shared/utils/userLocalData.utils';
import { RepairItem } from '@core/models/repair-item.model';
import { SeamstressAssignModalComponent } from './seamstress-assign-modal.component';
import { UnassignConfirmModalComponent } from './unassign-confirm-modal.component';
import { JobReviewModalComponent } from './job-review-modal.component';
import { ConvertHtmlToPdf } from '../../../shared/utils/convertHtmlToPdf';
import { ClientUseCases } from '../../../domain/usecases/client.usecases';
import { GarmentUseCases } from '../../../domain/usecases/garment.usecases';
import { Garment } from '../../../core/models/garment.model';
import { RepairTypeUseCases } from '../../../domain/usecases/repair-type.usecases';
import { RepairType } from '../../../core/models/repair-type.model';
import { Payment } from '../../../core/models/payment.model';
import {
  RepairTicketComponent,
  RepairTicketPaymentData
} from '../../../shared/tickets/repair-ticket/repair-ticket.component';

@Component({
  selector: 'app-repair-detail',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterModule,
    SeamstressAssignModalComponent,
    UnassignConfirmModalComponent,
    JobReviewModalComponent,
    RepairTicketComponent
  ],
  schemas: [CUSTOM_ELEMENTS_SCHEMA],
  templateUrl: './repair-detail.component.html',
  styleUrls: ['./repair-detail.component.scss', 
    './repair-detail.ticket.scss', 
    './repair-detail.payment.scss', 
    './repair-detail.receipt.scss']
})

export class RepairDetailComponent implements OnInit, OnDestroy {
  // ─── Repair ───────────────────────────────────────────────────
  isLoading = signal(true);
  errorMessage = '';

  // ─── Advance Ticket ───────────────────────────────────────────
  showAdvancePaymentTicket = signal(false);
  pendingAdvancePaymentTicket = signal(false);
  showAssignModalJobReview = signal(false);

  advancePaymentMinimum = 0;
  advancePaymentMaximum = 0;

  repair: Repair | null = null;
  userRole: UserRole | undefined;
  UserRole = UserRoleCode;
  RepairStatus = RepairStatusEnum;
  repairComment: RepairComment[] = [];
  
  comment: string = '';

  // ─── Seamstresses ─────────────────────────────────────────────
  showSeamstressAssignModal = signal(false);
  showUnassignConfirmModal = signal(false);
  isLoadingSeamstresses = signal(false);
  seamstresses: User[] = [];
  selectedPrimarySeamstress: User | null = null;
  selectedSecondarySeamstress: User | null = null;
  selectedGarmentItem: RepairItem | null = null;  

  // ─── Repair Ticket ────────────────────────────────────────────
  showTicket = signal(false);
  activeTicketItem: RepairItem | null = null;
  activeTicketIndex = 0;
  qrCodeDataUrl = '';

  // ─── Repair Items ─────────────────────────────────────────────
  repairItems: RepairItem[] = [];
  repairForm!: FormGroup;
  private destroy$ = new Subject<void>();

  // ─── Payment Modal ────────────────────────────────────────────
  showPaymentModal = signal(false);
  isAdvancePaymentMode  = signal(false);
  advancePaymentAmount: string | null = null;
  paymentType: 'cash' | 'card' | 'transfer' | 'mixed' = 'cash';
  cardType: 'debit' | 'credit' = 'debit';
  voucherId = '';
  cashAmount: string | null = null;
  transferAmount: string | null = null;
  mixedCashAmount: string | null = null;
  mixedCardAmount: string | null = null;
  mixedTransferAmount: string | null = null;

  // ─── Payment Ticket ───────────────────────────────────────────
  showPaymentTicket = signal(false);
  paymentDate: Date = new Date();
  paidPaymentType: 'cash' | 'card' | 'transfer' | 'mixed' = 'cash';
  paidCardType: 'debit' | 'credit' = 'debit';
  paidCashAmount: string | null = null;
  paidMixedCashAmount: string | null = null;
  paidMixedCardAmount: string | null = null;
  paidMixedTransferAmount: string | null = null;
  paidVoucherId = '';

  showClientEditModal = signal(false);

  editingClientName = '';
  editingClientPhone = '';
  editingClientEmail = '';
  clientEditError = '';

  isEditingItems = signal(false);
  editedGarmentIds: Record<string, string> = {};
  editedDescriptions: Record<string, string> = {};
  editedRepairTypeIds: Record<string, string[]> = {};
  editedEstimatedDeliveryDate = '';

  get repairTicketPaymentData(): RepairTicketPaymentData {
  const amountPaid = this.getRemainingBalance();

  return {
    amountPaid,
    cashAmount: this.paidPaymentType === 'mixed'
      ? this.getNumericAmount(this.paidMixedCashAmount)
      : this.getNumericAmount(this.paidCashAmount),

    cardAmount: this.paidPaymentType === 'mixed'
      ? this.getNumericAmount(this.paidMixedCardAmount)
      : this.paidPaymentType === 'card'
        ? amountPaid
        : 0,

    transferAmount: this.paidPaymentType === 'mixed'
      ? this.getNumericAmount(this.paidMixedTransferAmount)
      : this.paidPaymentType === 'transfer'
        ? amountPaid
        : 0,

    paymentType: this.paidPaymentType,
    cardType: this.paidCardType,
    voucherId: this.paidVoucherId,
    paymentDate: this.paymentDate
  };
}

repairTypes = toSignal(
  this.repairTypeUseCases.getAllRepairTypes().pipe(
    catchError(err => {
      console.error('Error loading repair types:', err);
      return of([] as RepairType[]);
    })
  ),
  { initialValue: [] as RepairType[] }
);
  
garments = toSignal(
  this.garmentUseCases
    .getActiveGarments(this.authService.currentUser?.store?.id)
    .pipe(
      catchError(err => {
        console.error('Error loading available garments:', err);
        return of([] as Garment[]);
      })
    ),
  { initialValue: [] as Garment[] }
);

  repairStatuses = toSignal(
    this.repairStatusUseCases.getAllRepairStatuses().pipe(
      catchError(err => {
        console.error('Error loading stores:', err);
        return of([] as RepairStatus[]);
      })
    ),
    { initialValue: [] as RepairStatus[] }
  );

  paymentTypes = toSignal(
    this.paymentTypeUseCases.getAllPaymentTypes().pipe(
      catchError(err => {
        console.error('Error loading payment types:', err);
        return of([] as PaymentType[]);
      })
    ),
    { initialValue: [] as PaymentType[] }
  );

  constructor(
    private route: ActivatedRoute,
    private router: Router,
    private repairUseCases: RepairUseCases,
    private repairStatusUseCases: RepairStatusUseCases,
    private paymentTypeUseCases: PaymentTypeUseCases,
    private paymentUseCases: PaymentUseCases,
    private userUseCases: UserUseCases,
    private authService: AuthService,
    private repairRealtimeService: RepairRealtimeService,
    private repairImpressionTicket: repairImpressionTicket,
    private whatsappApiService: WhatsappApiService,
    private toastService: ToastService,
    private convertHtmlToPdfService: ConvertHtmlToPdf,
    private clientUseCases: ClientUseCases,
    private garmentUseCases: GarmentUseCases,
    private repairTypeUseCases: RepairTypeUseCases,
  ) {}

 toggleItemsEdit(): void {
  if (!this.isEditingItems()) {
      this.editedGarmentIds = {};
      this.editedDescriptions = {};
      this.editedRepairTypeIds = {};

      this.editedEstimatedDeliveryDate = this.repair?.estimatedDeliveryDate
      ? new Date(this.repair.estimatedDeliveryDate).toISOString().split('T')[0]
      : '';

    for (const item of this.repair?.items ?? []) {
      if (item.id) {
        this.editedGarmentIds[item.id] = item.garment.id;
        this.editedDescriptions[item.id] = item.description;
        this.editedRepairTypeIds[item.id] =
          item.repairTypes.map(type => type.id);
      }
    }
  }

  this.isEditingItems.set(!this.isEditingItems());
}

deleteItem(item: RepairItem) {
  
  if(!this.repair) return;
  if(!item.id) return;

  const confirmed = window.confirm('¿Estás seguro de que deseas eliminar esta servicio?');

  if(!confirmed) return;

  const repairId = this.repair.id;

  this.repairUseCases.removeRepairItem(repairId, item.id).subscribe({
    next: () => {this.loadRepair(repairId);
    },
    error: () => {console.error('Error deleting repair item')},
  })
}

saveItemsEdit(): void {
  if (!this.repair) return;

  const repairId = this.repair.id;
  const requests = [];

  for (const item of this.repair.items ?? []) {
    if (!item.id) continue;

    const itemId = item.id;

    const garment = this.garments().find(
      g => g.id === this.editedGarmentIds[itemId]
    );

    const repairTypes = this.repairTypes().filter(
      type => this.editedRepairTypeIds[itemId]?.includes(type.id)
    );

    if (!garment || repairTypes.length === 0) continue;

    requests.push(
      this.repairUseCases.updateRepairItem(
        repairId,
        itemId,
        {
          garment,
          repairTypes,
          description: this.editedDescriptions[itemId],
          estimatedPrice: item.estimatedPrice,
          isPatternSource: item.isPatternSource
        }
      )
    );
  }

  const [year, month, day] =
  this.editedEstimatedDeliveryDate.split('-').map(Number);

  const estimatedDeliveryDate = new Date(
    year,
    month - 1,
    day,
    12,
    0,
    0
  );

  const dateRequest = this.repairUseCases.updateRepair(
    repairId,
    {
      estimatedDeliveryDate
    }
  );

  forkJoin([...requests, dateRequest]).subscribe({
    next: () => {
      this.isEditingItems.set(false);
      this.loadRepair(repairId);
    },
    error: (error) => {
      console.error('Error updating repair items:', error);
    }
  });
}

  async ngOnInit(): Promise<void> {
    this.userRole = this.authService.currentUser?.role;
    
    const repairId = this.route.snapshot.paramMap.get('id');
    
    if (repairId) {
      this.loadRepair(repairId);

      this.repairRealtimeService.events$
        .pipe(takeUntil(this.destroy$))
        .subscribe(event => {
          if (event.repair_id === repairId) {
            if (event.repair) {
              this.repair = event.repair;
              return;
            }

            this.loadRepair(repairId);
          }
        });
    } else {
      this.router.navigate(['/repairs']);
    }

    await this.ensureSwiper();
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  // ─── Repair ───────────────────────────────────────────────────
  private async ensureSwiper(): Promise<void> {
    if (typeof customElements === 'undefined') return;
    if (customElements.get('swiper-container')) return;
    registerSwiperElements();
  }

  loadRepair(id: string): void {
    this.isLoading.set(true);
    
    this.repairUseCases.getRepairById(id).subscribe({
      next: (repair) => { this.repair = repair; },
      error: (error) => { this.errorMessage = error.message || 'Error al cargar la reparación'; }});

    this.repairUseCases.getComments(id).subscribe({
      next: (comments) => { this.repairComment = Array.isArray(comments) ? comments : []; },
      error: () => { this.repairComment = []; }});
    
    this.isLoading.set(false);
  }

  getStatusClass(status: string): string {
    const statusMap: Record<RepairStatusEnum, string> = {
      [RepairStatusEnum.PENDING]: 'status-pending',
      [RepairStatusEnum.IN_PROGRESS]: 'status-in-progress',
      [RepairStatusEnum.IN_VALIDATION]: 'status-in-validation',
      [RepairStatusEnum.VALIDATED]: 'status-validated',
      [RepairStatusEnum.DELIVERED]: 'status-delivered'};
    
    return statusMap[status as RepairStatusEnum];
  }

  getRepairStatus(statusName: string): RepairStatus {
    const status = this.repairStatuses().find(s => s.name === statusName);
    return status || { id: '', name: statusName };
  }

  getItemStatusName(item: RepairItem): string {
    return item.repairStatus?.name || this.repair?.repairStatus?.name || RepairStatusEnum.PENDING;
  }

  getRepairTypeNames(item: RepairItem): string {
    const names = (item.repairTypes ?? []).map(type => type.name).filter(Boolean);
    return names.length > 0 ? names.join(', ') : 'Sin tipo';
  }

  isMuestra(item: RepairItem): boolean {
    return item.isPatternSource === true;
  }

  areAllItemsValidated(): boolean {
    const items = (this.repair?.items || []).filter(item => !item.isPatternSource);
    return items.length > 0 && items.every(item => this.getItemStatusName(item) === RepairStatusEnum.VALIDATED);
  }

  canManageItemStatus(item: RepairItem): boolean {
    if (this.isMuestra(item)) {
      return false;
    }

    if (!this.userRole) {
      return false;
    }

    if (this.areAllItemsValidated()) {
      return false;
    }

    const currentStatusName = this.getItemStatusName(item);
    const currentUserId = this.authService.currentUser?.id;

    // Admin and Receptionist can manage all statuses
    if (this.userRole.code === UserRoleCode.ADMIN || this.userRole.code === UserRoleCode.MANAGER)
      return true;

    // Receptionist: can manage transitions between IN_PROGRESS, IN_VALIDATION, VALIDATED
    if (this.userRole.code === UserRoleCode.RECEPTIONIST) {

      if(currentStatusName === RepairStatusEnum.VALIDATED)
        return false;

      return (
        currentStatusName === RepairStatusEnum.IN_PROGRESS ||
        currentStatusName === RepairStatusEnum.IN_VALIDATION ||
        currentStatusName === RepairStatusEnum.VALIDATED);
    }

    // Head Sewing: can manage transitions between IN_PROGRESS, IN_VALIDATION, VALIDATED
    if (this.userRole.code === UserRoleCode.HEADSEWING) {

      if(currentStatusName === RepairStatusEnum.VALIDATED)
        return false;

      return (
        currentStatusName === RepairStatusEnum.IN_PROGRESS ||
        currentStatusName === RepairStatusEnum.IN_VALIDATION ||
        currentStatusName === RepairStatusEnum.VALIDATED);
    }

    // Seamstress: can manage transitions between IN_PROGRESS and IN_VALIDATION (only if assigned)
    if (this.userRole.code === UserRoleCode.SEAMSTRESS) {
      if(!!currentUserId && item.assignedTo?.id === currentUserId)
        return currentStatusName === RepairStatusEnum.IN_VALIDATION ? false 
          : currentStatusName === RepairStatusEnum.IN_PROGRESS ? true : false;
    }

    return false;
  }

  private readonly STATUS_FLOW: RepairStatusEnum[] = [
    RepairStatusEnum.PENDING,
    RepairStatusEnum.IN_PROGRESS,
    RepairStatusEnum.IN_VALIDATION,
    RepairStatusEnum.VALIDATED,
    RepairStatusEnum.DELIVERED
  ];

  getItemPrevStatus(item: RepairItem): RepairStatus | null {
    if (this.isMuestra(item)) {
      return null;
    }

    const currentName = this.getItemStatusName(item) as RepairStatusEnum;
    
    const idx = this.STATUS_FLOW.indexOf(currentName);
    if (idx <= 0) 
      return null;

    const prevName = this.STATUS_FLOW[idx - 1];
    if (this.userRole?.code === UserRoleCode.SEAMSTRESS && (prevName === RepairStatusEnum.PENDING || prevName === RepairStatusEnum.IN_PROGRESS))
      return null;
    
    const status = this.getRepairStatus(prevName);
    return status.id ? status : null;
  }

  getItemNextStatus(item: RepairItem): RepairStatus | null {
    if (this.isMuestra(item)) {
      return null;
    }

    const currentName = this.getItemStatusName(item) as RepairStatusEnum;
    
    if (currentName === RepairStatusEnum.PENDING) 
      return null;
    
    const idx = this.STATUS_FLOW.indexOf(currentName);
    if (idx < 0 || idx >= this.STATUS_FLOW.length - 1) 
      return null;
    
    const nextName = this.STATUS_FLOW[idx + 1];
    if (this.userRole?.code === UserRoleCode.SEAMSTRESS && nextName === RepairStatusEnum.VALIDATED) 
      return null;
    
    const status = this.getRepairStatus(nextName);
    return status.id ? status : null;
  }

  onStatusBadgeClick(item: RepairItem, targetStatus: RepairStatus): void {
    if (this.isMuestra(item)) {
      return;
    }

    const currentStatusName = this.getItemStatusName(item);
    
    if (!targetStatus.id || currentStatusName === targetStatus.name) 
      return;

    if (currentStatusName === RepairStatusEnum.IN_PROGRESS && targetStatus.name === RepairStatusEnum.PENDING) {
      this.updateItemStatus(item, targetStatus);

      return;
    }

    // Check if transitioning from IN_VALIDATION to IN_PROGRESS
    const isValidationToProgressTransition = currentStatusName === RepairStatusEnum.IN_VALIDATION && targetStatus.name === RepairStatusEnum.IN_PROGRESS;
    this.updateItemStatus(item, targetStatus, isValidationToProgressTransition);    
  }

  getItemStatusTransitions(item: RepairItem): RepairStatus[] {
    if (this.isMuestra(item)) {
      return [];
    }

    const currentName = this.getItemStatusName(item);

    if (this.userRole?.code === UserRoleCode.SEAMSTRESS) {
      if (currentName === RepairStatusEnum.IN_PROGRESS) {
        return [
          this.getRepairStatus(RepairStatusEnum.IN_VALIDATION)
        ];
      }

      // If the current status is IN_VALIDATION, no transitions are available
      if (currentName === RepairStatusEnum.IN_VALIDATION) {
        return [];
      }

      return [this.getRepairStatus(currentName)];
    }

    if (currentName === RepairStatusEnum.PENDING) {
      return [
        this.getRepairStatus(RepairStatusEnum.PENDING),
        this.getRepairStatus(RepairStatusEnum.IN_PROGRESS)
      ];
    }

    if (currentName === RepairStatusEnum.IN_PROGRESS) {
      return [
        this.getRepairStatus(RepairStatusEnum.PENDING),
        this.getRepairStatus(RepairStatusEnum.IN_PROGRESS),
        this.getRepairStatus(RepairStatusEnum.IN_VALIDATION)
      ];
    }

    if (currentName === RepairStatusEnum.IN_VALIDATION) {
      return [
        this.getRepairStatus(RepairStatusEnum.IN_PROGRESS),
        this.getRepairStatus(RepairStatusEnum.IN_VALIDATION),
        this.getRepairStatus(RepairStatusEnum.VALIDATED)
      ];
    }

    if (currentName === RepairStatusEnum.VALIDATED) {
      return [
        this.getRepairStatus(RepairStatusEnum.IN_VALIDATION),
        this.getRepairStatus(RepairStatusEnum.VALIDATED),
        this.getRepairStatus(RepairStatusEnum.DELIVERED)
      ];
    }

    return [this.getRepairStatus(RepairStatusEnum.DELIVERED)];
  }

  onItemStatusChange(item: RepairItem, selectedStatusName: string): void {
    const currentStatusName = this.getItemStatusName(item);
    if (selectedStatusName === currentStatusName)
      return;

    const selectedStatus = this.getRepairStatus(selectedStatusName);
    if (!selectedStatus.id) 
      return;

    this.updateItemStatus(item, selectedStatus);
  }

  updateItemStatus(item: RepairItem, newStatus: RepairStatus, openCommentsModal: boolean = false): void {
    if (!item.id) {
      return;
    }

    this.repairUseCases.updateRepairItemStatus(item.id, newStatus).subscribe({
      next: (updatedRepair) => {
        this.repair = updatedRepair;
        this.toastService.show('Estado de la prenda actualizado', 'success');
        
        if (openCommentsModal) {
          this.openAssignModalJobReview();
        }

        if (updatedRepair?.repairStatus?.name === RepairStatusEnum.VALIDATED) {
          this.whatsappApiService.sendNotification({
            phone: updatedRepair.customerPhone,
            customer_name: updatedRepair.customerName,
            repair_id: updatedRepair.id.substring(0, 8), // Shorten ID for message
            event: 'validated'
          }).subscribe(result => {
            if (result.success) {
              this.toastService.show('Notificación WhatsApp enviada: reparación lista', 'success');
            } else {
              this.toastService.show('No se pudo enviar la notificación WhatsApp', 'error');
            }});}
      },
      error: (error) => {
        this.toastService.show('Error al actualizar el estado de la prenda', 'error', 'bottom-right');
        this.errorMessage = error.message || 'Error al actualizar el estado de la prenda';}
    });
  }

  hasItemsInWork(): boolean {
    const items = this.repair?.items || [];
    return items.some(item => {
      const statusName = this.getItemStatusName(item);
      return statusName === RepairStatusEnum.PENDING || statusName === RepairStatusEnum.IN_PROGRESS;
    });
  }

 async reprintTicket(): Promise<void> {
  const repair = this.repair;

  if (!repair) return;

  // Ticket inicial / servicio
  if (repair.repairStatus.name !== RepairStatusEnum.DELIVERED) {
    this.showAdvancePaymentTicket.set(true);

    await this.waitForTicketRender();

    try {
      await this.repairImpressionTicket.simplePrintAndWait();
    } finally {
      this.showAdvancePaymentTicket.set(false);
    }

    return;
  }

  // Ticket final / entrega
  this.paymentUseCases
    .getPaymentsByRepairId(repair.id)
    .subscribe({
      next: async (payments) => {

        const finalPayments = payments.filter(
          payment => !payment.isAdvance
        );

        const cashAmount = finalPayments
          .filter(payment => payment.paymentType.name === 'Efectivo')
          .reduce((total, payment) => total + Number(payment.amount), 0);

        const cardAmount = finalPayments
          .filter(payment => payment.paymentType.name === 'Tarjeta')
          .reduce((total, payment) => total + Number(payment.amount), 0);

        const transferAmount = finalPayments
          .filter(payment => payment.paymentType.name === 'Transferencia')
          .reduce((total, payment) => total + Number(payment.amount), 0);

        const usedMethods = [
          cashAmount > 0,
          cardAmount > 0,
          transferAmount > 0
        ].filter(Boolean).length;

        if (usedMethods > 1) {
          this.paidPaymentType = 'mixed';
        } else if (cardAmount > 0) {
          this.paidPaymentType = 'card';
        } else if (transferAmount > 0) {
          this.paidPaymentType = 'transfer';
        } else {
          this.paidPaymentType = 'cash';
        }

        this.paidCashAmount = cashAmount.toString();

        this.paidMixedCashAmount = cashAmount.toString();
        this.paidMixedCardAmount = cardAmount.toString();
        this.paidMixedTransferAmount = transferAmount.toString();

        const cardPayment = finalPayments.find(
          payment => payment.paymentType.name === 'Tarjeta'
        );

        this.paidCardType = cardPayment?.isDebit
          ? 'debit'
          : 'credit';

        this.paidVoucherId = cardPayment?.voucherId ?? '';

        this.paymentDate =
          finalPayments[0]?.paymentDate ??
          repair.actualDeliveryDate ??
          new Date();

        // Renderizamos el ticket solo para poder imprimirlo
        this.showPaymentTicket.set(true);

        await this.waitForTicketRender();

        try {
          await this.repairImpressionTicket.simplePrintAndWait();
        } finally {
          this.showPaymentTicket.set(false);
        }
      },

      error: (error) => {
        console.error('Error loading payments:', error);

        this.toastService.show(
          'No se pudieron obtener los pagos de la orden.',
          'error'
        );
      }
    });
}
  // ─── Seamstresses ─────────────────────────────────────────────
  openSeamstressAssignModal(item: RepairItem): void {
    if (this.isMuestra(item)) {
      return;
    }

    this.selectedGarmentItem = item;
    this.selectedPrimarySeamstress = item.assignedTo || null;
    this.selectedSecondarySeamstress = item.attendedBy || null;
    this.loadSeamstresses();
    this.showSeamstressAssignModal.set(true);
  }

  closeSeamstressAssignModal(): void {
    this.showSeamstressAssignModal.set(false);
    this.closeUnassignConfirmModal();
    this.selectedGarmentItem = null;
    this.selectedPrimarySeamstress = null;
    this.selectedSecondarySeamstress = null;
  }

  openUnassignConfirmModal(): void {
    this.showUnassignConfirmModal.set(true);
  }

  closeUnassignConfirmModal(): void {
    this.showUnassignConfirmModal.set(false);
  }

  // ─── Job Reviews ─────────────────────────────────────────────
  openAssignModalJobReview(): void {
      this.showAssignModalJobReview.set(true);
  }

  closeAssignModalJobReview(): void {
      this.showAssignModalJobReview.set(false);
  }

  loadSeamstresses(): void {
    this.isLoadingSeamstresses.set(true);
    
    this.userUseCases.getUnassignedSeamstressesAndHeadSewing().subscribe({
      next: (users) => {
        this.seamstresses = users.filter(u => u.isActive);
        this.isLoadingSeamstresses.set(false);
      },
      error: () => {
        this.isLoadingSeamstresses.set(false);
      }});
  }

  getAssignedSeamstressesLabel(item: RepairItem): string {
    const assignedNames = [item.assignedTo?.name, item.attendedBy?.name]
      .filter((name): name is string => Boolean(name && name.trim().length > 0));

    if (!assignedNames.length) {
      return 'Sin asignar';
    }

    return assignedNames.join(' / ');
  }

  isSeamstressAlreadyAssigned(seamstress: User): boolean {
    return (this.repair?.items || []).some(item =>
      item.id !== this.selectedGarmentItem?.id &&
      (
        item.assignedTo?.id === seamstress.id ||
        item.assignedToId === seamstress.id ||
        item.attendedBy?.id === seamstress.id ||
        item.attendedById === seamstress.id
      ));
  }

  isPrimaryOptionDisabled(seamstress: User): boolean {
    if (this.selectedSecondarySeamstress?.id === seamstress.id) {
      return true;
    }

    return this.isSeamstressAlreadyAssigned(seamstress);
  }

  isSecondaryOptionDisabled(seamstress: User): boolean {
    if (!this.selectedPrimarySeamstress) {
      return true;
    }

    if (this.selectedPrimarySeamstress.id === seamstress.id) {
      return true;
    }

    return this.isSeamstressAlreadyAssigned(seamstress);
  }

  selectPrimarySeamstress(seamstress: User): void {
    if (this.isPrimaryOptionDisabled(seamstress)) return;
    this.selectedPrimarySeamstress = seamstress;
  }

  selectSecondarySeamstress(seamstress: User): void {
    if (this.isSecondaryOptionDisabled(seamstress)) return;
    this.selectedSecondarySeamstress = seamstress;
  }

  selectSeamstress(seamstress: User): void {
    if (this.isSeamstressAlreadyAssigned(seamstress)) return;
    this.selectedPrimarySeamstress = seamstress;
  }

  assignSeamstressToGarment(): void {
    if (!this.repair?.id || !this.selectedGarmentItem || !this.selectedPrimarySeamstress)
      return;

    const selectedGarmentItemId = this.selectedGarmentItem.id;
    const selectedPrimarySeamstress = this.selectedPrimarySeamstress;
    const selectedSecondarySeamstress = this.selectedSecondarySeamstress;
    const wasItemPending = this.getItemStatusName(this.selectedGarmentItem) === RepairStatusEnum.PENDING;

    const assignments = [{
      itemId: this.selectedGarmentItem.id!,
      seamstressId: this.selectedPrimarySeamstress.id,
      secondarySeamstressId: this.selectedSecondarySeamstress?.id
    }];

    this.repairUseCases.assignRepairGarments(this.repair.id, assignments)
      .subscribe({
        next: (updatedRepair) => {
          if (selectedGarmentItemId) {
            updatedRepair.items = (updatedRepair.items || []).map(item =>
              item.id === selectedGarmentItemId
                ? {
                    ...item,
                    assignedToId: selectedPrimarySeamstress.id,
                    assignedTo: selectedPrimarySeamstress,
                    attendedById: selectedSecondarySeamstress?.id,
                    attendedBy: selectedSecondarySeamstress || undefined
                  }
                : item
            );
          }

          this.repair = updatedRepair;
          
          // If item was pending, transition it to IN_PROGRESS
          if (wasItemPending && selectedGarmentItemId) {
            const item = this.repair.items?.find(i => i.id === selectedGarmentItemId);
            if (item) {
              const inProgressStatus = this.getRepairStatus(RepairStatusEnum.IN_PROGRESS);
              if (inProgressStatus.id) {
                this.updateItemStatus(item, inProgressStatus);
              }
            }
          }

          this.toastService.show('Prenda asignada exitosamente', 'success', 'bottom-right');
          this.closeSeamstressAssignModal();
        },
        error: (error) => {
          this.toastService.show('Error al asignar la prenda', 'error', 'bottom-right');
          console.error(error);
          this.errorMessage = error.message || 'Error al asignar la prenda';
        }
      });
  }

  unassignSeamstressFromGarment(): void {
    if (!this.repair?.id || !this.selectedGarmentItem?.id)
      return;

    this.closeUnassignConfirmModal();

    const selectedGarmentItemId = this.selectedGarmentItem.id;
    const assignments = [{
      itemId: selectedGarmentItemId,
      seamstressId: undefined,
      secondarySeamstressId: undefined
    }];

    this.repairUseCases.assignRepairGarments(this.repair.id, assignments)
      .subscribe({
        next: (updatedRepair) => {
          updatedRepair.items = (updatedRepair.items || []).map(item =>
            item.id === selectedGarmentItemId
              ? {
                  ...item,
                  assignedToId: undefined,
                  assignedTo: undefined,
                  attendedById: undefined,
                  attendedBy: undefined
                }
              : item
          );

          this.repair = updatedRepair;
          
          // Automatically transition to PENDING status
          if (selectedGarmentItemId) {
            const item = this.repair.items?.find(i => i.id === selectedGarmentItemId);
            if (item) {
              const pendingStatus = this.getRepairStatus(RepairStatusEnum.PENDING);
              if (pendingStatus.id) {
                this.updateItemStatus(item, pendingStatus);
              }
            }
          }

          this.toastService.show('Asignación removida. Prenda en estado Pendiente', 'success', 'bottom-right');
          this.closeSeamstressAssignModal();
        },
        error: (error) => {
          this.toastService.show('Error al desasignar la prenda', 'error', 'bottom-right');
          console.error(error);
          this.errorMessage = error.message || 'Error al desasignar la prenda';
        }
      });
  }

  isAssigned(): boolean {
    return this.repair?.items?.some(item =>
      !!item.assignedToId ||
      !!item.assignedTo ||
      !!item.attendedById ||
      !!item.attendedBy
    ) ?? false;
  }

  async confirmJobReview(): Promise<void> {
    if (!this.comment.trim() || !this.repair) 
      return;

    const currentUserId = getStoredUserId() ?? '';

    this.repairUseCases.addComment(this.repair.id, this.comment.trim(), currentUserId).subscribe({
      next: (savedComment) => {
        this.repairComment = [savedComment, ...(Array.isArray(this.repairComment) ? this.repairComment : [])];
        this.comment = '';

        this.toastService.show('Comentario agregado exitosamente', 'success');
        this.closeAssignModalJobReview();
      },
      error: (error) => {
        this.toastService.show('Error al agregar el comentario: ' + error.message, 'error');
      }
    });
  }

  isNotAllowedToDeliver(): boolean {
    return this.repair?.repairStatus?.name === RepairStatusEnum.VALIDATED && this.hasItemsInWork();
  }

  // ─── Repair Ticket ────────────────────────────────────────────
  async generateTicket(): Promise<void> {
    if (!this.repair) 
      return;

    try {
      const ticketData = await this.repairImpressionTicket.generateTicketData(this.repair);
      this.qrCodeDataUrl = ticketData.qrCodeDataUrl;

      await this.triggerWorkOrderPrint();
    } catch (error) {
      console.error('Error generating QR code:', error);
    }
  }

  closeTicket(): void {
    this.showTicket.set(false);
    this.activeTicketItem = null;
    this.activeTicketIndex = 0;
    if (this.pendingAdvancePaymentTicket()) {
      this.openAdvancePaymentTicket();
    }
  }

  // ─── Payment Modal ────────────────────────────────────────────
  openPaymentModal(): void {
    this.initializePaymentModal();
    this.isAdvancePaymentMode.set(false);
    this.showPaymentModal.set(true);
  }

  closePaymentModal(): void {
  this.initializePaymentModal();
  this.isAdvancePaymentMode.set(false);
  this.advancePaymentAmount = null;
    this.showPaymentModal.set(false);

  }

 openAdvancePaymentModal(): void {
  if (!this.repair) return;

  if ((this.repair.advancePayment ?? 0) > 0) {
    return;
  }

  this.initializePaymentModal();

  this.isAdvancePaymentMode.set(true);
  this.advancePaymentAmount = null;

  this.showPaymentModal.set(true);
}
getAdvancePaymentTotal(): number {
   switch (this.paymentType) {
    case 'cash':
      return this.getNumericAmount(this.cashAmount);

    case 'transfer':
      return this.getNumericAmount(this.transferAmount);

    case 'card':
      return this.getNumericAmount(this.advancePaymentAmount);

    case 'mixed':
      return Math.round(
        (
          this.getNumericAmount(this.mixedCashAmount) +
          this.getNumericAmount(this.mixedCardAmount) +
          this.getNumericAmount(this.mixedTransferAmount)
        ) * 100
      ) / 100;

    default:
      return 0;
  }
}

confirmAdvancePayment(): void {
  if (!this.repair) return;

  if ((this.repair.advancePayment ?? 0) > 0) {
    this.toastService.show(
      'La reparación ya tiene un anticipo.',
      'error'
    );
    return;
  }

  const total = this.getAdvancePaymentTotal();

  if (total <= 0) {
    this.toastService.show(
      'Ingresa un anticipo válido.',
      'error'
    );
    return;
  }

  const repairTotal =
    this.repair.finalPrice ??
    this.repair.estimatedPrice ??
    0;

  if (total > repairTotal) {
    this.toastService.show(
      'El anticipo no puede ser mayor al total de la reparación.',
      'error'
    );
    return;
  }

  const cashAmount =
    this.paymentType === 'mixed'
      ? this.getNumericAmount(this.mixedCashAmount)
      : this.paymentType === 'cash'
        ? total
        : 0;

  const cardAmount =
    this.paymentType === 'mixed'
      ? this.getNumericAmount(this.mixedCardAmount)
      : this.paymentType === 'card'
        ? total
        : 0;

  const transferAmount =
    this.paymentType === 'mixed'
      ? this.getNumericAmount(this.mixedTransferAmount)
      : this.paymentType === 'transfer'
        ? total
        : 0;

  if (cardAmount > 0 && !this.voucherId.trim()) {
    this.toastService.show(
      'Ingresa el número de voucher.',
      'error'
    );
    return;
  }

  const cashType = cashAmount > 0
    ? this.resolveSelectedAdvancePaymentType('cash')
    : undefined;

  const cardType = cardAmount > 0
    ? this.resolveSelectedAdvancePaymentType('card')
    : undefined;

  const transferType = transferAmount > 0
    ? this.resolveSelectedAdvancePaymentType('transfer')
    : undefined;

  if (
    (cashAmount > 0 && !cashType) ||
    (cardAmount > 0 && !cardType) ||
    (transferAmount > 0 && !transferType)
  ) {
    this.toastService.show(
      'No se pudo identificar el tipo de pago.',
      'error'
    );
    return;
  }

  const payments: Partial<Payment>[] = [];

  if (cashAmount > 0 && cashType) {
    payments.push({
      repair: this.repair,
      paymentType: cashType,
      amount: cashAmount,
      isDebit: false,
      isAdvance: true
    });
  }

  if (cardAmount > 0 && cardType) {
    payments.push({
      repair: this.repair,
      paymentType: cardType,
      amount: cardAmount,
      isDebit: this.cardType === 'debit',
      voucherId: this.voucherId.trim(),
      isAdvance: true
    });
  }

  if (transferAmount > 0 && transferType) {
    payments.push({
      repair: this.repair,
      paymentType: transferType,
      amount: transferAmount,
      isDebit: false,
      isAdvance: true
    });
  }

  const repairId = this.repair.id;

  this.paymentUseCases
    .addAdvancePayment(payments)
    .subscribe({
      next: () => {
        this.toastService.show(
          'Anticipo registrado correctamente.',
          'success'
        );

        this.closePaymentModal();
        this.loadRepair(repairId);
      },

      error: error => {
        console.error(
          'Error adding advance payment:',
          error
        );

        this.toastService.show(
          'No se pudo registrar el anticipo.',
          'error'
        );
      }
    });
}

  settlementPaymentTicketUrl: string | null = null;

  confirmPayment(): void {
    if (!this.repair) 
      return;

    const deliveredStatus = this.getRepairStatus(RepairStatusEnum.DELIVERED);
    
    this.repairUseCases.updateRepairStatus(this.repair.id, deliveredStatus).subscribe({
      next: (updatedRepair) => {
        const remaining = this.getRemainingBalance();
        const cashPaid = this.getNumericAmount(this.cashAmount);
        const transferPaid = this.getNumericAmount(this.transferAmount);
        const mixedCashPaid = this.getNumericAmount(this.mixedCashAmount);
        const mixedCardPaid = this.getNumericAmount(this.mixedCardAmount);
        const mixedTransferPaid = this.getNumericAmount(this.mixedTransferAmount);
        const mixedTotal = this.roundToTwo(mixedCashPaid + mixedCardPaid + mixedTransferPaid);

        this.paidPaymentType = this.paymentType;
        this.paidCardType = this.cardType;
        this.paidVoucherId = this.voucherId;
        this.paidCashAmount = this.cashAmount ?? "0";
        this.paidMixedCashAmount = this.mixedCashAmount ?? "0";
        this.paidMixedCardAmount = this.mixedCardAmount ?? "0";
        this.paidMixedTransferAmount = this.mixedTransferAmount ?? "0";
        this.paymentDate = new Date();

        if (this.paymentType === 'mixed') {
          if (mixedTotal < remaining) {
            this.toastService.show('El pago mixto debe cubrir el saldo restante.', 'error');
            this.handleRepairUpdated(updatedRepair);
            
            return;
          }

          if (mixedTotal > remaining) {
            this.toastService.show('El pago mixto no puede ser mayor al saldo restante.', 'error');
            this.handleRepairUpdated(updatedRepair);
            
            return;
          }

          if (mixedCardPaid > remaining) {
            this.toastService.show('El pago con tarjeta no puede ser mayor al saldo restante.', 'error');
            this.handleRepairUpdated(updatedRepair);
            
            return;
          }

          if (mixedCardPaid > 0 && !this.voucherId.trim()) {
            this.toastService.show('Ingresa el ID del voucher para registrar el pago con tarjeta.', 'error');
            this.handleRepairUpdated(updatedRepair);
            
            return;
          }
        }

        const cashPaymentAmount = this.paymentType === 'mixed'
          ? mixedCashPaid
          : this.paymentType === 'cash'
            ? (cashPaid > 0  && cashPaid > remaining ? remaining : cashPaid)
            : 0;
        const transferPaymentAmount = this.paymentType === 'mixed'
          ? mixedTransferPaid
          : this.paymentType === 'transfer'
            ? (transferPaid > 0 ? transferPaid : remaining)
            : 0;
        const cardPaymentAmount = this.paymentType === 'mixed'
          ? mixedCardPaid
          : this.paymentType === 'card'
            ? remaining
            : 0;
        const needsCash = cashPaymentAmount > 0;
        const needsCard = cardPaymentAmount > 0;
        const needsTransfer = transferPaymentAmount > 0;
        const paymentTypeCash = needsCash ? this.resolveSelectedAdvancePaymentType('cash') : undefined;
        const paymentTypeCard = needsCard ? this.resolveSelectedAdvancePaymentType('card') : undefined;
        const paymentTypeTransfer = needsTransfer ? this.resolveSelectedAdvancePaymentType('transfer') : undefined;

        if ((needsCash && !paymentTypeCash) || (needsCard && !paymentTypeCard) || (needsTransfer && !paymentTypeTransfer)) {
          if (needsCash && !paymentTypeCash && needsCard && !paymentTypeCard && needsTransfer && !paymentTypeTransfer) {
            this.toastService.show('La reparación se actualizó, pero no se pudieron mapear los tipos de pago de la reparación.', 'error');
          } else if (needsCash && !paymentTypeCash) {
            this.toastService.show('La reparación se actualizó, pero no se pudo mapear el tipo de pago en efectivo.', 'error');
          } else if (needsCard && !paymentTypeCard) {
            this.toastService.show('La reparación se actualizó, pero no se pudo mapear el tipo de pago con tarjeta.', 'error');
          } else if (needsTransfer && !paymentTypeTransfer) {
            this.toastService.show('La reparación se actualizó, pero no se pudo mapear el tipo de pago con transferencia.', 'error');
          }
          
          this.handleRepairUpdated(updatedRepair);
          
          return;
        }

        const paymentRequests = [];

        if (needsCash && paymentTypeCash) {
          paymentRequests.push(this.paymentUseCases.createPayment({
            repair: updatedRepair,
            paymentType: paymentTypeCash,
            amount: cashPaymentAmount,
            isDebit: false,
            isAdvance: false,
            createdBy: this.authService.currentUser!,
            paymentDate: new Date() }));
        }

        if (needsTransfer && paymentTypeTransfer) {
          paymentRequests.push(this.paymentUseCases.createPayment({
            repair: updatedRepair,
            paymentType: paymentTypeTransfer,
            amount: transferPaymentAmount,
            isDebit: false,
            isAdvance: false,
            createdBy: this.authService.currentUser!,
            paymentDate: new Date() }));
        }

        if (needsCard && paymentTypeCard) {
          paymentRequests.push(this.paymentUseCases.createPayment({
            repair: updatedRepair,
            paymentType: paymentTypeCard,
            amount: cardPaymentAmount,
            isDebit: this.paidCardType === 'debit',
            voucherId: this.voucherId || undefined,
            isAdvance: false,
            createdBy: this.authService.currentUser!,
            paymentDate: new Date() }));
        }

        if (paymentRequests.length === 0) {
          this.showPaymentTicket.set(true);

          setTimeout(() => {
            this.printPaymentTicket();
            this.closePaymentTicket();
            this.goBack();
          }, 100);

          this.handleRepairUpdated(updatedRepair);
          this.closePaymentModal();
          
          return;
        }

        forkJoin(paymentRequests).subscribe({
          next: () => { this.handleRepairUpdated(updatedRepair); },
          error: () => {
            this.toastService.show('La reparación se actualizó, pero no se pudo registrar el pago.', 'error');
            this.handleRepairUpdated(updatedRepair);}});

        this.closePaymentModal();        

        setTimeout(async () => {
          this.showPaymentTicket.set(true);

          await this.waitForTicketRender();          
          
          try {
            const blob = await this.convertHtmlToPdfService.convertirHtmlToPdf("SettlementPaymentTicketPdf", "SettlementPaymentTicket.pdf");
            const url = await firstValueFrom(this.paymentUseCases.uploadFinalPaymentPdf(this.repair?.id!, blob));
            
            this.settlementPaymentTicketUrl = url;
          } catch (uploadError) {
            console.warn('Upload falló, pero la descarga continúa: ', uploadError);
            
            this.toastService.show('No se pudo subir el PDF del ticket de pago.', 'error');
          }
          
          this.printPaymentTicket();
          this.closePaymentTicket();
          this.goBack();
        }, 100);

        // setTimeout(() => 
          this.whatsappApiService.sendNotification({
            phone: updatedRepair.customerPhone,
            customer_name: updatedRepair.customerName,
            repair_id: updatedRepair.id.substring(0, 8),
            event: 'delivered',
            url: this.settlementPaymentTicketUrl || undefined
          }).subscribe(result => {
            if (result.success) {
              this.toastService.show('Notificación WhatsApp enviada al cliente', 'success');
            } else {
              this.toastService.show('No se pudo enviar la notificación WhatsApp', 'error');
            }
          })
          // , 5000);
      },
      error: (error) => { this.errorMessage = error.message || 'Error al actualizar el estado';}});
  }

  openClientEditModal(): void {
  if (!this.repair?.client) {
    this.toastService.show('No se encontró la información del cliente', 'error');
    return;
  }

  this.editingClientName = this.repair.client.fullName;
  this.editingClientPhone = this.repair.client.personalPhone;
  this.editingClientEmail = this.repair.client.email ?? '';
  this.clientEditError = '';

  this.showClientEditModal.set(true);
}

closeClientEditModal(): void {
  this.showClientEditModal.set(false);
  this.clientEditError = '';
}

onClientPhoneInput(event: Event): void {
  const input = event.target as HTMLInputElement;
  const sanitized = input.value.replace(/\D/g, '').slice(0, 10);

  input.value = sanitized;
  this.editingClientPhone = sanitized;
}

saveClientChanges(): void {
  if (!this.repair?.client || !this.repair.client.store) {
    this.clientEditError = 'No se encontró la información completa del cliente';
    return;
  }

  if (!this.editingClientName.trim()) {
    this.clientEditError = 'El nombre es requerido';
    return;
  }

  if (!/^\d{10}$/.test(this.editingClientPhone)) {
    this.clientEditError = 'El teléfono debe tener 10 dígitos';
    return;
  }

  const email = this.editingClientEmail.trim();

  this.clientUseCases.updateClient(this.repair.client.id, {
    fullName: this.editingClientName.trim(),
    personalPhone: this.editingClientPhone,
    email: email || undefined,
    store: this.repair.client.store
  }).subscribe({
    next: () => {
      if (!this.repair) return;

      this.repairUseCases.updateRepair(this.repair.id, {
        customerName: this.editingClientName.trim(),
        customerPhone: this.editingClientPhone,
        customerEmail: email || undefined
      }).subscribe({
        next: (updatedRepair) => {
          this.repair = updatedRepair;
          this.closeClientEditModal();

          this.toastService.show(
            'Cliente actualizado correctamente',
            'success'
          );
        },
        error: () => {
          this.clientEditError =
            'El cliente se actualizó, pero no se pudo actualizar la orden';
        }
      });
    },
    error: () => {
      this.clientEditError = 'Error al actualizar el cliente';
    }
  });
}

  onPaymentTypeChange( selectedType: 'cash' | 'card' | 'transfer' | 'mixed'): void {
    if (selectedType === 'card') {
      this.advancePaymentAmount = null;
      this.cashAmount = null;
      this.mixedCashAmount = null;
      this.mixedCardAmount = null;
      this.mixedTransferAmount = null;
      
      return;
    }

    if (selectedType === 'cash') {
      this.transferAmount = null;
      this.mixedCashAmount = null;
      this.mixedCardAmount = null;
      this.mixedTransferAmount = null;

      return;
    }

    this.cashAmount = null;
    this.transferAmount = null;
  }

  isEnabledConfirmPayment(): boolean {
    const remaining = this.getRemainingBalance();

    if(remaining <= 0) {
      return false;
    }

    if (this.paymentType === 'cash') {
      const cashPaid = this.getNumericAmount(this.cashAmount);
      
      return !this.cashAmount?.trim() || cashPaid < remaining;
    }

    if (this.paymentType === 'transfer') {
      const transferPaid = this.getNumericAmount(this.transferAmount);
      
      return !this.transferAmount?.trim() || transferPaid < remaining;
    }

    if (this.paymentType === 'card') {
      return !this.voucherId.trim();
    }

    const mixedCash = this.getNumericAmount(this.mixedCashAmount);
    const mixedCard = this.getNumericAmount(this.mixedCardAmount);
    const mixedTransfer = this.getNumericAmount(this.mixedTransferAmount);
    const mixedTotal = this.roundToTwo(mixedCash + mixedCard + mixedTransfer);

    if (mixedCard > remaining) {
      return true;
    }

    if (mixedTotal < remaining) {
      return true;
    }

    if (mixedTotal > remaining) {
      return true;
    }

    if (mixedCard > 0 && !this.voucherId.trim()) {
      return true;
    }

    return false;
  }

  onCashAmountInput(event: Event): void {
    this.cashAmount = this.sanitizeDecimalInput(event);
  }

  onTransferAmountInput(event: Event): void {
    this.transferAmount = this.sanitizeDecimalInput(event);
  }

  onMixedCashAmountInput(event: Event): void {
    this.mixedCashAmount = this.sanitizeDecimalInput(event);
  }

  onMixedTransferAmountInput(event: Event): void {
    this.mixedTransferAmount = this.sanitizeDecimalInput(event);
  }

  onMixedCardAmountInput(event: Event): void {
    this.mixedCardAmount = this.sanitizeDecimalInput(event);
  }

  getRemainingBalance(): number {
    const total = this.repair?.finalPrice ?? this.repair?.estimatedPrice ?? 0;
    const advance = this.repair?.advancePayment ?? 0;
    
    return Math.round((total - advance) * 100) / 100;
  }

  // ─── Payment Ticket ───────────────────────────────────────────
  closePaymentTicket(): void {
    this.showPaymentTicket.set(false);
  }

  printPaymentTicket(): void {
    this.repairImpressionTicket.simplePrint();
  }

  goBack(): void {
    this.router.navigate(['/repairs']);
  }

  // ─── Helpers ──────────────────────────────────────────────────
  private sanitizeDecimalInput(event: Event): string {
    const input = event.target as HTMLInputElement;
    const sanitizedValue = input.value
      .replace(/[^0-9.]/g, '')
      .replace(/(\..*)\./g, '$1');

    if (input.value !== sanitizedValue) {
      input.value = sanitizedValue;
    }

    return sanitizedValue;
  }

  private formatToTwoDecimals(value: number): string {
    return value.toFixed(2);
  }

  private getAdvanceNumericValue(value: unknown): number {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : 0;
  }

  private getMixedAdvanceTotal(): number {
    const cash = this.getAdvanceNumericValue(this.repairForm?.get('advancePaymentCash')?.value);
    const card = this.getAdvanceNumericValue(this.repairForm?.get('advancePaymentCard')?.value);
    return Math.round((cash + card) * 100) / 100;
  }

  private updateMixedAdvanceTotal(): void {
    const total = this.getMixedAdvanceTotal();
    const formattedTotal = this.formatToTwoDecimals(total);
    this.repairForm.get('advancePayment')?.setValue(formattedTotal, { emitEvent: false });
    this.repairForm.get('advancePayment')?.updateValueAndValidity({ emitEvent: false });
  }

  private calculateAdvancePaymentMinimum(items: RepairItem[] = this.repairItems): number {
    const totalEstimated = items.reduce((sum, item) => sum + (item.estimatedPrice || 0), 0);
    return totalEstimated > 0 ? Math.round((totalEstimated / 2) * 100) / 100 : 0;
  }

  private calculateAdvancePaymentMaximum(items: RepairItem[] = this.repairItems): number {
    const totalEstimated = items.reduce((sum, item) => sum + (item.estimatedPrice || 0), 0);
    return totalEstimated > 0 ? Math.round(totalEstimated * 100) / 100 : 0;
  }

  private getNumericAmount(value: string | null | undefined): number {
    const numericValue = Number(value);
    return Number.isFinite(numericValue) ? numericValue : 0;
  }

  private roundToTwo(value: number): number {
    return Math.round(value * 100) / 100;
  }

  private resolveSelectedAdvancePaymentType(paymentType: 'cash' | 'card' | 'transfer'): PaymentType | undefined {
    const aliases = paymentType === 'cash'
      ? ['cash', 'efectivo']
      : paymentType === 'card'
        ? ['card', 'tarjeta']
        : ['transfer', 'transferencia'];

    return this.paymentTypes().find(type => {
      const code = type.code?.toLowerCase() || '';
      const name = type.name?.toLowerCase() || '';
      
      return aliases.some(alias => code.includes(alias) || name.includes(alias));
    });
  }

  private handleRepairUpdated(repair: Repair): void {
    this.repair = repair; // Store the created repair for ticket generation
    this.isLoading.set(false);
  }

  get hasMixedCardPayment(): boolean {
    return this.paymentType === 'mixed' && this.getNumericAmount(this.mixedCardAmount) > 0;
  }

  get hasPaidMixedCardPayment(): boolean {
    return this.paidPaymentType === 'mixed' && this.getNumericAmount(this.paidMixedCardAmount) > 0;
  }

  private initializePaymentModal(): void {
    this.paymentType = 'cash';
    this.cardType = 'debit';
    this.voucherId = '';
    this.cashAmount = null;
    this.mixedCashAmount = null;
    this.mixedCardAmount = null;
  }

  onItemsChange(items: RepairItem[]): void {
    this.repairItems = items;
    this.advancePaymentMinimum = this.calculateAdvancePaymentMinimum(items);
    this.advancePaymentMaximum = this.calculateAdvancePaymentMaximum(items);
    
    const formattedAdvance = this.formatToTwoDecimals(this.advancePaymentMinimum);
    const paymentType = this.repairForm.get('advancePaymentType')?.value as 'cash' | 'card' | 'mixed';

    if (paymentType === 'mixed') {
      this.repairForm.patchValue({
        advancePaymentCash: formattedAdvance,
        advancePaymentCard: this.formatToTwoDecimals(0)
      }, { emitEvent: false });
      this.updateMixedAdvanceTotal();
    } else {
      this.repairForm.get('advancePayment')?.setValue(formattedAdvance, { emitEvent: false });
    }

    this.repairForm.get('advancePayment')?.updateValueAndValidity({ emitEvent: false });
  }

  printTicket(): void {
    void this.triggerWorkOrderPrint();
  }

  closeAdvancePaymentTicket(): void {
    this.showAdvancePaymentTicket.set(false);
    this.pendingAdvancePaymentTicket.set(false);
    this.router.navigate(['/repairs']);
  }

  printAdvancePaymentTicket(): void {
    this.repairImpressionTicket.simplePrint();
  }

  private openAdvancePaymentTicket(): void {
    this.pendingAdvancePaymentTicket.set(false);
    this.showAdvancePaymentTicket.set(true);
  }

  async printItemTicket(item: RepairItem, index: number): Promise<void> {
  if (!this.repair) return;

  // 1. Generar el QR
  const ticketData = await this.repairImpressionTicket.generateTicketData(this.repair);
  this.qrCodeDataUrl = ticketData.qrCodeDataUrl;

  // 2. Decirle al template qué prenda pintar
  this.activeTicketItem = item;
  this.activeTicketIndex = index;

  // 3. Mostrar el ticket y esperar a que se dibuje
  this.showTicket.set(true);
  await this.waitForTicketRender();

  // 4. Imprimir y cerrar
  try {
    await this.repairImpressionTicket.simplePrintAndWait();
  } finally {
    this.closeTicket();
  }
}

  private async triggerWorkOrderPrint(redirectAfterPrint = false): Promise<void> {
    if (!this.repair) {
      return;
    }

    const items = this.repair.items?.length ? this.repair.items : [undefined];

    for (let index = 0; index < items.length; index += 1) {
      this.activeTicketItem = items[index] ?? null;
      this.activeTicketIndex = index;
      this.showTicket.set(true);

      await this.waitForTicketRender();

      try {
        await this.repairImpressionTicket.simplePrintAndWait();
      } catch (error) {
        console.error('Error printing work order tickets:', error);
        this.toastService.show('No se pudieron imprimir todos los tickets', 'error');
        this.closeTicket();
        return;
      }
    }

    this.showTicket.set(false);
    this.activeTicketItem = null;
    this.activeTicketIndex = 0;

    if (this.pendingAdvancePaymentTicket()) {
      this.openAdvancePaymentTicket();

      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          this.printAdvancePaymentTicket();
          this.closeAdvancePaymentTicket();

          if (redirectAfterPrint) {
            void this.router.navigate(['/repairs']);
          }
        });
      });

      return;
    }

    if (redirectAfterPrint) {
      void this.router.navigate(['/repairs']);
    }
  }

  private waitForTicketRender(): Promise<void> {
    return new Promise(resolve => {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => resolve());
      });
    });
  }
}
