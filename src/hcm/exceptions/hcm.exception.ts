export class HcmUnavailableException extends Error {
  constructor(message = 'HCM system is currently unavailable') {
    super(message);
    this.name = 'HcmUnavailableException';
  }
}

export class HcmInsufficientBalanceException extends Error {
  constructor(message = 'Insufficient balance in HCM') {
    super(message);
    this.name = 'HcmInsufficientBalanceException';
  }
}
