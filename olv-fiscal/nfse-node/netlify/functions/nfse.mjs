import {createGateway} from '../../transport.mjs';
const gateway=createGateway({secret:process.env.OLV_NFSE_TRANSPORT_SECRET,cnpj:process.env.OLV_RHCS_CNPJ});
export default gateway;
export const config={path:'/nfse-transport'};
