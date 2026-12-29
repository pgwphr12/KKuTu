'use strict';
// pg 8.7.1 may throw while processing an unsolicited PostgreSQL result packet.
// Terminate that TCP connection so pg-pool discards it and lets a later query use a clean connection.
// This deliberately does not synthesize rows or suppress the query's failure.
module.exports=function createRecoveringClient(Base){
    class RecoveringClient extends Base {}
    function guard(method){
        const original=Base.prototype[method];
        if(typeof original!=='function')return;
        RecoveringClient.prototype[method]=function(message){
            if(this._kkutuProtocolFailed)return;
            if(!this.activeQuery){
                this._kkutuProtocolFailed=true;
                this.readyForQuery=false;
                this._queryable=false;
                const error=new Error('PostgreSQL unexpected query result; discarding connection');
                error.code='KKUTU_PG_PROTOCOL';
                this.connection.stream.destroy(error);
                return;
            }
            return original.call(this,message);
        };
    }
    ['_handleRowDescription','_handleDataRow','_handleCommandComplete','_handlePortalSuspended','_handleEmptyQuery','_handleParseComplete'].forEach(guard);
    const ready=Base.prototype._handleReadyForQuery;
    RecoveringClient.prototype._handleReadyForQuery=function(message){
        if(!this._kkutuProtocolFailed)return ready.call(this,message);
    };
    return RecoveringClient;
};
