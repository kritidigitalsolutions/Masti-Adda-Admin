const { makeAdminOffers } = require("./discountCodes.controller");
const a = makeAdminOffers(false);
module.exports = { createVoucher: a.create, getVouchers: a.list, updateVoucher: a.update, deleteVoucher: a.deactivate };
