const { makeAdminOffers } = require("./discountCodes.controller");
const a = makeAdminOffers(true);
module.exports = { createPromo: a.create, getPromos: a.list, updatePromo: a.update, deletePromo: a.deactivate, reconcilePromo: a.reconcile };
