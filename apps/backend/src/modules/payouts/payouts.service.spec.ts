import { Test, TestingModule } from '@nestjs/testing';
import { PayoutsService } from './payouts.service';
import {
  PaymentAdapterRegistry,
  JaibPaymentAdapter,
  JawaliPaymentAdapter,
  CashPaymentAdapter,
  OneCashPaymentAdapter,
  EasyPaymentAdapter,
  SandboxPaymentAdapter,
} from '../deposits/adapters/yemen-payment.adapters';
import { PrismaService } from '../../database/prisma.service';
import { LedgerService } from '../ledger/ledger.service';
import { WalletService } from '../wallet/wallet.service';
import {
  CurrencyCode,
  PaymentChannelCode,
  PayoutStatus,
} from '@digital-topup/shared';
import { BadRequestException } from '@nestjs/common';

describe('Phase 05 — AT-18: Outbound Payouts, Failure & Unknown Safety', () => {
  let payoutsService: PayoutsService;
  let adapterRegistry: PaymentAdapterRegistry;
  let ledgerService: LedgerService;

  const mockPrisma = {
    payoutRequest: {
      findUnique: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      update: jest.fn(),
    },
  };

  const mockLedgerService = {
    holdWalletBalance: jest.fn().mockResolvedValue({}),
    releaseWalletHold: jest.fn().mockResolvedValue({}),
    recordPayoutSettlement: jest.fn().mockResolvedValue({
      transaction: { id: 'LTX-PO-CONFIRMED-01', txNumber: 'LTX-PO-01', status: 'POSTED' },
    }),
  };

  const mockWalletService = {
    getWallet: jest.fn().mockResolvedValue({
      id: 'w-cust-yer',
      userId: 'user-customer-003',
      currency: CurrencyCode.YER,
      balance: 100000,
      lockedBalance: 0,
      isFrozen: false,
    }),
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        PayoutsService,
        PaymentAdapterRegistry,
        JaibPaymentAdapter,
        JawaliPaymentAdapter,
        CashPaymentAdapter,
        OneCashPaymentAdapter,
        EasyPaymentAdapter,
        SandboxPaymentAdapter,
        { provide: PrismaService, useValue: mockPrisma },
        { provide: LedgerService, useValue: mockLedgerService },
        { provide: WalletService, useValue: mockWalletService },
      ],
    }).compile();

    payoutsService = module.get<PayoutsService>(PayoutsService);
    adapterRegistry = module.get<PaymentAdapterRegistry>(PaymentAdapterRegistry);
    ledgerService = module.get<LedgerService>(LedgerService);
  });

  describe('AT-18: Outbound Payout Idempotency', () => {
    it('idempotencyKey prevents duplicate payout creation', async () => {
      const payload = {
        currency: CurrencyCode.YER,
        amount: 25000,
        channelCode: PaymentChannelCode.WALLET,
        destinationAccount: 'TEST-ONLY-SANDBOX-ACC',
        beneficiaryName: 'Automated Test Beneficiary',
        idempotencyKey: 'IDEMP-PO-KEY-101',
      };

      const res1 = await payoutsService.createPayoutRequest('user-customer-003', payload);
      expect(res1.success).toBe(true);
      expect(res1.payout.payoutNumber).toBeDefined();

      // Submit identical request with same key
      const res2 = await payoutsService.createPayoutRequest('user-customer-003', payload);
      expect(res2.success).toBe(true);
      expect(res2.payout.id).toBe(res1.payout.id); // Exactly same record returned!
      expect(mockLedgerService.holdWalletBalance).toHaveBeenCalledTimes(1); // Held only once!
    });
  });

  describe('AT-18 / P05: BLOCKED_EXTERNAL for Yemeni Bank Channels', () => {
    it('rejects outbound payouts to an unverified inactive Yemeni wallet before creating a request', async () => {
      await expect(
        payoutsService.createPayoutRequest('user-customer-003', {
          currency: CurrencyCode.YER,
          amount: 15000,
          channelCode: PaymentChannelCode.JAIB,
          destinationAccount: 'TEST-ONLY-NOT-A-RECEIVER',
          beneficiaryName: 'Automated Test Beneficiary',
          idempotencyKey: 'IDEMP-PO-BLOCKED-01',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockLedgerService.holdWalletBalance).not.toHaveBeenCalled();
    });

    it('does not allow a manual transfer to use an unverified wallet receiver account', async () => {
      await expect(
        payoutsService.createPayoutRequest('user-customer-003', {
          currency: CurrencyCode.YER,
          amount: 15000,
          channelCode: PaymentChannelCode.JAIB,
          destinationAccount: 'TEST-ONLY-NOT-A-RECEIVER',
          beneficiaryName: 'Automated Test Beneficiary',
          idempotencyKey: 'IDEMP-PO-MANUAL-01',
        }),
      ).rejects.toThrow(BadRequestException);
      expect(mockLedgerService.holdWalletBalance).not.toHaveBeenCalled();
      expect(mockLedgerService.recordPayoutSettlement).not.toHaveBeenCalled();
    });
  });

  describe('AT-18: Outbound Failure & UNKNOWN Safety', () => {
    it('AT-18: Payout failure releases locked hold immediately without double debit', async () => {
      const adapter = adapterRegistry.getAdapter(PaymentChannelCode.WALLET)!;
      jest.spyOn(adapter, 'payout').mockResolvedValueOnce({
        success: false,
        status: 'FAILED',
        message: 'Rejected by partner bank',
      });

      const req = await payoutsService.createPayoutRequest('user-customer-003', {
        currency: CurrencyCode.YER,
        amount: 50000,
        channelCode: PaymentChannelCode.WALLET,
        destinationAccount: 'SANDBOX-ACC-01',
        beneficiaryName: 'أحمد محمد الحاشدي',
        idempotencyKey: 'IDEMP-PO-FAIL-01',
      });

      await payoutsService.approvePayout('user-finance-002', req.payout.id);

      const dispatchResult = await payoutsService.dispatchPayout('user-finance-002', req.payout.id);

      expect(dispatchResult.status).toBe(PayoutStatus.FAILED);
      expect(mockLedgerService.releaseWalletHold).toHaveBeenCalledWith(
        'w-cust-yer',
        50000,
      );
    });

    it('AT-18: On timeout or network exception, status transitions to UNKNOWN and retries are suspended (no double debit, no blind refund)', async () => {
      const req = await payoutsService.createPayoutRequest('user-customer-003', {
        currency: CurrencyCode.YER,
        amount: 50000,
        channelCode: PaymentChannelCode.WALLET,
        destinationAccount: 'SANDBOX-ACC-01',
        beneficiaryName: 'أحمد محمد الحاشدي',
        idempotencyKey: 'IDEMP-PO-UNKNOWN-01',
      });

      await payoutsService.approvePayout('user-finance-002', req.payout.id);

      // Simulate adapter network exception / timeout
      const adapter = adapterRegistry.getAdapter(PaymentChannelCode.WALLET)!;
      jest.spyOn(adapter, 'payout').mockRejectedValueOnce(new Error('Gateway Timeout / Socket Hangup'));

      const dispatchResult = await payoutsService.dispatchPayout('user-finance-002', req.payout.id);

      expect(dispatchResult.status).toBe(PayoutStatus.UNKNOWN);
      expect(dispatchResult.message).toContain('حالة التحويل غير مؤكدة لدى المزود');
      expect(dispatchResult.message).toContain('AT-18');

      // Crucial AT-18 checks:
      // 1. Release wallet hold was NOT called (funds remain locked pending reconciliation)
      expect(mockLedgerService.releaseWalletHold).not.toHaveBeenCalled();
      // 2. Settlement was NOT called (funds not marked credited to bank)
      expect(mockLedgerService.recordPayoutSettlement).not.toHaveBeenCalled();
    });
  });
});
